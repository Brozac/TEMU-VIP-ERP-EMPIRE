import { NextRequest } from 'next/server';
import { execFile, spawn, type ChildProcessWithoutNullStreams } from 'child_process';
import path from 'path';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function GET(req: NextRequest) {
  const targetUrl = req.nextUrl.searchParams.get('url');
  
  let parsedUrl: URL;
  try {
    parsedUrl = new URL(targetUrl || '');
  } catch {
    return new Response('[ERROR] Please provide a valid 1688 HTTPS URL.\n', {
      status: 400,
      headers: { 'Content-Type': 'text/plain; charset=utf-8' }
    });
  }
  if (parsedUrl.protocol !== 'https:' ||
      (parsedUrl.hostname !== '1688.com' && !parsedUrl.hostname.endsWith('.1688.com'))) {
    return new Response('[ERROR] Scout accepts HTTPS URLs from 1688.com only.\n', {
      status: 400,
      headers: { 'Content-Type': 'text/plain; charset=utf-8' }
    });
  }

  const scriptsDir = path.join(process.cwd(), 'scripts');
  const encoder = new TextEncoder();
  let childProcess: ChildProcessWithoutNullStreams | null = null;

  const stream = new ReadableStream({
    start(controller) {
      // 🎯 استدعاء 1688_scout.js مباشرة مع تمرير الرابط النقي
      childProcess = spawn(process.execPath, [path.join(scriptsDir, '1688_scout.js'), parsedUrl.toString()], {
        cwd: scriptsDir,
        env: { ...process.env }
      });

      childProcess.stdout.on('data', (data: Buffer) => {
        controller.enqueue(encoder.encode(data.toString()));
      });

      childProcess.stderr.on('data', (data: Buffer) => {
        controller.enqueue(encoder.encode(`[ERROR] ${data.toString()}`));
      });

      childProcess.on('error', (err: Error) => {
        controller.enqueue(encoder.encode(`\n❌ [LAUNCH ERROR]: ${err.message}\n`));
        controller.close();
      });

      childProcess.on('close', (code: number) => {
        controller.enqueue(encoder.encode(`\n🏁 Scout mission finished with exit code: ${code}\n`));
        controller.close();
      });
    },
    cancel() {
      // 🛡️ قتل شجرة العمليات ومتصفح Chromium فوراً إذا أوقف المستخدم البث
      if (childProcess && childProcess.pid) {
        console.log(`⚠️ Scout stopped. Killing PID ${childProcess.pid} and Chrome processes...`);
        execFile('taskkill', ['/pid', String(childProcess.pid), '/T', '/F'], (err) => {
          if (err) console.error('Taskkill error:', err.message);
        });
      }
    }
  });

  return new Response(stream, { 
    headers: { 
      'Content-Type': 'text/plain; charset=utf-8',
      'Cache-Control': 'no-cache, no-transform',
      'Connection': 'keep-alive'
    } 
  });
}