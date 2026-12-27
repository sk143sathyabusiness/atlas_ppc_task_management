import asyncio

import httpx
import pytest

from app.services.remote import DriveFetcher, OneDriveFetcher


def _run(coro):
    return asyncio.run(coro)


def _client(handler) -> httpx.AsyncClient:
    return httpx.AsyncClient(transport=httpx.MockTransport(handler))


def test_drive_rejects_file_with_oversized_content_length():
    async def handler(request):
        return httpx.Response(200, headers={"content-length": "11"}, content=b"hello world")

    async def scenario():
        async with _client(handler) as http:
            fetcher = DriveFetcher(http, None, max_bytes=5)
            with pytest.raises(RuntimeError, match="abc123: file exceeds 5 bytes"):
                await fetcher.fetch("https://drive.google.com/file/d/abc123/view")

    _run(scenario())


def test_drive_aborts_while_streaming_past_limit():
    async def chunks():
        yield b"123456"
        yield b"78901"

    async def handler(request):
        return httpx.Response(200, content=chunks())

    async def scenario():
        async with _client(handler) as http:
            fetcher = DriveFetcher(http, None, max_bytes=5)
            with pytest.raises(RuntimeError, match="abc123: file exceeds 5 bytes"):
                await fetcher.fetch("https://drive.google.com/file/d/abc123/view")

    _run(scenario())


def test_drive_accepts_file_within_limit():
    async def handler(request):
        return httpx.Response(200, content=b"a,b\n")

    async def scenario():
        async with _client(handler) as http:
            fetcher = DriveFetcher(http, None, max_bytes=5)
            files = await fetcher.fetch("https://drive.google.com/file/d/abc123/view")
            assert [(file.name, file.data) for file in files] == [("abc123", b"a,b\n")]

    _run(scenario())


def test_onedrive_folder_skips_oversized_children():
    async def handler(request):
        url = str(request.url)
        if url.endswith("/driveItem"):
            return httpx.Response(200, json={"folder": {}})
        if url.endswith("/children"):
            return httpx.Response(
                200,
                json={
                    "value": [
                        {
                            "name": "big.csv",
                            "file": {},
                            "@microsoft.graph.downloadUrl": "https://download.example/big.csv",
                        },
                        {
                            "name": "small.csv",
                            "file": {},
                            "@microsoft.graph.downloadUrl": "https://download.example/small.csv",
                        },
                    ]
                },
            )
        if url == "https://download.example/big.csv":
            return httpx.Response(200, headers={"content-length": "100"}, content=b"x" * 100)
        if url == "https://download.example/small.csv":
            return httpx.Response(200, content=b"a,b\n")
        return httpx.Response(404)

    async def scenario():
        async with _client(handler) as http:
            fetcher = OneDriveFetcher(http, None, None, None, max_bytes=10)
            files = await fetcher.fetch("https://1drv.ms/u/s!xyz")
            assert [(file.name, file.data) for file in files] == [("small.csv", b"a,b\n")]

    _run(scenario())


def test_onedrive_single_file_over_limit_raises():
    async def handler(request):
        url = str(request.url)
        if url.endswith("/driveItem"):
            return httpx.Response(200, json={"name": "trims.csv"})
        if url.endswith("/content"):
            return httpx.Response(200, headers={"content-length": "100"}, content=b"x" * 100)
        return httpx.Response(404)

    async def scenario():
        async with _client(handler) as http:
            fetcher = OneDriveFetcher(http, None, None, None, max_bytes=10)
            with pytest.raises(RuntimeError, match="trims.csv: file exceeds 10 bytes"):
                await fetcher.fetch("https://1drv.ms/u/s!xyz")

    _run(scenario())
