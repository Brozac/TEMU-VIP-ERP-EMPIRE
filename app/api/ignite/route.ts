import { NextRequest } from 'next/server';
import { spawn, exec } from 'child_process';
import path from 'path';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function GET(req: NextRequest) {
  const store = (req.nextUrl.searchParams.get('store') || 'B').toUpperCase();
  const scriptsDir = path.join(process.cwd(), 'scripts'); 
  const encoder = new TextEncoder();

  let childProcess: any = null;

  const stream = new ReadableStream({
    start(controller) {
      // إطلاق السكربت في بيئة الويندوز مع shell: true
      childProcess = spawn('node', ['masterRun_v2.js', `--store=${store}`], { 
        cwd: scriptsDir, 
        shell: true,
        env: { ...process.env, STORE_TYPE: store } 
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
        controller.enqueue(encoder.encode(`\n🏁 Process finished with exit code: ${code}\n`));
        controller.close();
      });
    },
    cancel() {
      // 🛡️ قتل شجرة العمليات بالكامل في الويندوز فوراً لتفادي تعليق الميكرو
      if (childProcess && childProcess.pid) {
        console.log(`⚠️ User stopped stream. Terminating PID ${childProcess.pid} on Windows...`);
        exec(`taskkill /pid ${childProcess.pid} /T /F`, (err) => {
          if (err) console.error('Taskkill error:', err.message);
        });
      }
    }
  });

  return new Response(stream, { 
    headers: { 
      'Content-Type': 'text/plain; charset=utf-8',
      'Cache-Control': 'no-cache',
      'Connection': 'keep-alive'
    } 
  });
}