import { NextRequest } from 'next/server';
import { spawn, exec } from 'child_process';
import path from 'path';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function GET(req: NextRequest) {
  const targetUrl = req.nextUrl.searchParams.get('url');
  
  if (!targetUrl || !targetUrl.startsWith('http')) {
    return new Response('[ERROR] Please provide a valid 1688 target URL starting with http/https.\n', { 
      status: 400,
      headers: { 'Content-Type': 'text/plain; charset=utf-8' }
    });
  }

  const scriptsDir = path.join(process.cwd(), 'scripts'); 
  const encoder = new TextEncoder();
  let childProcess: any = null;

  const stream = new ReadableStream({
    start(controller) {
      // 🎯 استدعاء 1688_scout.js مباشرة مع تمرير الرابط النقي
      childProcess = spawn('node', ['1688_scout.js', targetUrl], { 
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
        exec(`taskkill /pid ${childProcess.pid} /T /F`, (err) => {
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