import assert from 'node:assert/strict'
import { sendEmail } from './email.ts'

// Minimal SMTP server that counts connections and accepts AUTH PLAIN / LOGIN.
async function startFakeSmtp() {
  const listener = Deno.listen({ hostname: '127.0.0.1', port: 0 })
  const state = { connections: 0, messages: 0 }
  const sockets = new Set<Deno.TcpConn>()

  const handle = async (conn: Deno.TcpConn) => {
    sockets.add(conn)
    state.connections++
    const decoder = new TextDecoder()
    const encoder = new TextEncoder()
    const write = (line: string) => conn.write(encoder.encode(`${line}\r\n`))
    const send = (line: string) => void write(line)
    let buffer = ''
    let inData = false
    let loginStage = 0
    let dataLines = 0

    send('220 localhost ESMTP')

    try {
      for await (const chunk of conn.readable) {
        buffer += decoder.decode(chunk, { stream: true })
        let idx: number
        while ((idx = buffer.indexOf('\n')) >= 0) {
          const line = buffer.slice(0, idx).replace(/\r$/, '')
          buffer = buffer.slice(idx + 1)
          if (inData) {
            if (line === '.') {
              inData = false
              state.messages++
              send('250 2.0.0 queued')
            } else if (line.length) {
              dataLines++
            }
            continue
          }
          if (loginStage === 1) {
            loginStage = 2
            send('334 UGFzc3dvcmQ6')
            continue
          }
          if (loginStage === 2) {
            loginStage = 0
            send('235 2.7.0 authenticated')
            continue
          }
          const upper = line.toUpperCase()
          if (upper.startsWith('EHLO') || upper.startsWith('HELO')) {
            send('250-localhost')
            send('250-AUTH PLAIN LOGIN')
            send('250 SIZE 10485760')
          } else if (upper.startsWith('AUTH PLAIN')) {
            send('235 2.7.0 authenticated')
          } else if (upper.startsWith('AUTH LOGIN')) {
            loginStage = 1
            send('334 VXNlcm5hbWU6')
          } else if (upper.startsWith('MAIL FROM') || upper.startsWith('RCPT TO') || upper.startsWith('RSET') || upper.startsWith('NOOP')) {
            send('250 2.0.0 ok')
          } else if (upper.startsWith('DATA')) {
            inData = true
            dataLines = 0
            send('354 end with <CRLF>.<CRLF>')
          } else if (upper.startsWith('QUIT')) {
            send('221 2.0.0 bye')
            conn.close()
            return
          } else {
            send('250 2.0.0 ok')
          }
        }
      }
    } catch {
      // Client closed the pooled connection.
    } finally {
      sockets.delete(conn)
    }
  }

  const acceptLoop = (async () => {
    for await (const conn of listener) {
      void handle(conn)
    }
  })()

  return {
    port: listener.addr.port,
    state,
    async close() {
      listener.close()
      for (const conn of sockets) conn.close()
      await acceptLoop.catch(() => {})
    },
  }
}

Deno.test('sendEmail reuses a pooled SMTP connection for concurrent messages', async () => {
  const smtp = await startFakeSmtp()
  Deno.env.set('SMTP_HOST', '127.0.0.1')
  Deno.env.set('SMTP_PORT', String(smtp.port))
  Deno.env.set('SMTP_USER', 'test@example.com')
  Deno.env.set('SMTP_PASS', 'test-password')
  Deno.env.set('SMTP_FROM', 'test@example.com')
  Deno.env.delete('GMAIL_ADDRESS')
  Deno.env.delete('GMAIL_APP_PASSWORD')

  try {
    const results = await Promise.all(
      Array.from({ length: 8 }, (_, i) =>
        sendEmail({
          to: `recipient${i}@example.com`,
          subject: `Message ${i}`,
          text: `Body ${i}`,
        }),
      ),
    )
    assert.deepEqual(results, Array(8).fill('sent'))
    assert.equal(smtp.state.messages, 8)
    assert.ok(
      smtp.state.connections <= 2,
      `expected pooled connections <= 2, got ${smtp.state.connections}`,
    )
  } finally {
    await smtp.close()
  }
})
