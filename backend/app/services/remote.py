import base64
import re
from dataclasses import dataclass
from typing import Protocol

import httpx

_DRIVE_FILE_PATTERN = re.compile(r"/file/d/([A-Za-z0-9_-]+)")
_ONEDRIVE_PATTERN = re.compile(r"^https://(1drv\.ms/|.*sharepoint\.com/)")
_FILENAME_PATTERN = re.compile(r'filename="?([^";]+)"?')

_DRIVE_DOWNLOAD_URL = "https://drive.google.com/uc?export=download&id={file_id}"
_GRAPH_SHARES_URL = "https://graph.microsoft.com/v1.0/shares/{share_id}/driveItem"
_MS_TOKEN_URL = "https://login.microsoftonline.com/{tenant}/oauth2/v2.0/token"


@dataclass
class RemoteFile:
    name: str
    data: bytes


class RemoteFileTooLarge(RuntimeError):
    pass


class RemoteFetcher(Protocol):
    async def fetch(self, link: str) -> list[RemoteFile]: ...


def extract_drive_file_id(link: str) -> str | None:
    match = _DRIVE_FILE_PATTERN.search(link)
    return match.group(1) if match else None


def extract_onedrive_share_url(link: str) -> str | None:
    return link if _ONEDRIVE_PATTERN.match(link) else None


def _filename(response: httpx.Response, fallback: str) -> str:
    match = _FILENAME_PATTERN.search(response.headers.get("content-disposition", ""))
    return match.group(1) if match else fallback


def _is_html(response: httpx.Response) -> bool:
    return response.headers.get("content-type", "").startswith("text/html")


async def _bounded_content(response: httpx.Response, name: str, max_bytes: int) -> bytes:
    declared = response.headers.get("content-length")
    if declared is not None and declared.isdigit() and int(declared) > max_bytes:
        raise RemoteFileTooLarge(f"{name}: file exceeds {max_bytes} bytes")
    buffer = bytearray()
    async for chunk in response.aiter_bytes():
        buffer.extend(chunk)
        if len(buffer) > max_bytes:
            raise RemoteFileTooLarge(f"{name}: file exceeds {max_bytes} bytes")
    return bytes(buffer)


class DriveFetcher:
    def __init__(self, http: httpx.AsyncClient, api_key: str | None, max_bytes: int) -> None:
        self._http = http
        self._api_key = api_key
        self._max_bytes = max_bytes

    async def fetch(self, link: str) -> list[RemoteFile]:
        file_id = extract_drive_file_id(link)
        if file_id is None:
            raise ValueError(f"{link}: Drive folder links are not supported")
        url = _DRIVE_DOWNLOAD_URL.format(file_id=file_id)
        response = await self._http.get(url, follow_redirects=True)
        response.raise_for_status()
        if self._api_key and _is_html(response):
            response = await self._http.get(f"{url}&confirm=t", follow_redirects=True)
            response.raise_for_status()
        name = _filename(response, file_id)
        return [RemoteFile(name=name, data=await _bounded_content(response, name, self._max_bytes))]


class OneDriveFetcher:
    def __init__(
        self,
        http: httpx.AsyncClient,
        client_id: str | None,
        client_secret: str | None,
        tenant_id: str | None,
        max_bytes: int,
    ) -> None:
        self._http = http
        self._client_id = client_id
        self._client_secret = client_secret
        self._tenant_id = tenant_id
        self._max_bytes = max_bytes

    async def _auth_headers(self) -> dict[str, str]:
        if not (self._client_id and self._client_secret and self._tenant_id):
            return {}
        response = await self._http.post(
            _MS_TOKEN_URL.format(tenant=self._tenant_id),
            data={
                "grant_type": "client_credentials",
                "client_id": self._client_id,
                "client_secret": self._client_secret,
                "scope": "https://graph.microsoft.com/.default",
            },
        )
        response.raise_for_status()
        return {"Authorization": f"Bearer {response.json()['access_token']}"}

    async def _get_json(self, url: str, headers: dict[str, str]) -> dict:
        response = await self._http.get(url, headers=headers)
        response.raise_for_status()
        return response.json()

    async def _download(self, url: str, name: str, headers: dict[str, str]) -> RemoteFile:
        response = await self._http.get(url, headers=headers, follow_redirects=True)
        response.raise_for_status()
        return RemoteFile(name=name, data=await _bounded_content(response, name, self._max_bytes))

    async def fetch(self, link: str) -> list[RemoteFile]:
        share_url = extract_onedrive_share_url(link)
        if share_url is None:
            raise ValueError(f"{link}: not a OneDrive share link")
        encoded = base64.urlsafe_b64encode(share_url.encode("utf-8")).decode("ascii").rstrip("=")
        share_id = f"u!{encoded}"
        headers = await self._auth_headers()
        item_url = _GRAPH_SHARES_URL.format(share_id=share_id)
        item = await self._get_json(item_url, headers)
        if "folder" in item:
            children = await self._get_json(f"{item_url}/children", headers)
            files: list[RemoteFile] = []
            for child in children.get("value", []):
                download_url = child.get("@microsoft.graph.downloadUrl")
                if "file" not in child or not download_url:
                    continue
                try:
                    files.append(await self._download(download_url, child["name"], {}))
                except RemoteFileTooLarge:
                    continue
            return files
        name = item.get("name") or "onedrive-file"
        return [await self._download(f"{item_url}/content", name, headers)]
