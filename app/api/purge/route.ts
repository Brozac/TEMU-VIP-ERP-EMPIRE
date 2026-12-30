import { NextRequest } from 'next/server';
import { execFile, spawn, type ChildProcessWithoutNullStreams } from 'child_process';
import path from 'path';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function GET(req: NextRequest) {
  const isExecute = req.nextUrl.searchParams.get('execute') === 'true';
  const store = (req.nextUrl.searchParams.get('store') || 'B').toUpperCase();
  if (!['A', 'B', 'ALL'].includes(store)) {
    return new Response('Store must be A, B, or ALL.\n', { status: 400 });
  }
  
  const scriptsDir = path.join(process.cwd(), 'scripts'); 
  const encoder = new TextEncoder();

  let childProcess: ChildProcessWithoutNullStreams | null = null;

  // 🛡️ بناء قائمة الـ Arguments بذكاء
  const args = ['emergency_purge_junk_v2.js', `--store=${store}`];
  if (isExecute) {
    args.push('--execute');
  }

  const stream = new ReadableStream({
    start(controller) {
      // Start the script directly; shell parsing is not needed for this argument list.
      childProcess = spawn(process.execPath, [path.join(scriptsDir, args[0]), ...args.slice(1)], {
        cwd: scriptsDir, 
        env: { 
          ...process.env, 
          STORE_TYPE: store 
        } 
      });

      childProcess.stdout.on('data', (data: Buffer) => {
        controller.enqueue(encoder.encode(data.toString()));
      });

      childProcess.stderr.on('data', (data: Buffer) => {
        controller.enqueue(encoder.encode(`[ERROR] ${data.toString()}`));
      });

      // 🛡️ منع تجميد الداشبورد في حال فشل الإطلاق
      childProcess.on('error', (err: Error) => {
        controller.enqueue(encoder.encode(`\n❌ [LAUNCH ERROR]: ${err.message}\n`));
        controller.close();
      });

      childProcess.on('close', (code: number) => {
        controller.enqueue(encoder.encode(`\n🏁 Emergency purge finished with exit code: ${code}\n`));
        controller.close();
      });
    },
    cancel() {
      // 🛡️ قتل العملية بالكامل فوراً إذا تم إلغاء الاتصال على الويندوز
      if (childProcess && childProcess.pid) {
        console.log(`⚠️ User aborted purge. Killing PID ${childProcess.pid} on Windows...`);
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