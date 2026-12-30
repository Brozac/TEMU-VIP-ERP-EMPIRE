import { NextRequest } from 'next/server';
import { execFile, spawn, type ChildProcessWithoutNullStreams } from 'child_process';
import path from 'path';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function GET(req: NextRequest) {
  const action = req.nextUrl.searchParams.get('action') || 'reprocess';
  const store = (req.nextUrl.searchParams.get('store') || 'B').toUpperCase();
  if (!['A', 'B'].includes(store)) {
    return new Response('Store must be A or B.\n', { status: 400 });
  }
  const scriptsDir = path.join(process.cwd(), 'scripts'); 
  const encoder = new TextEncoder();

  let scriptName = 'reprocess_v2.js';
  let scriptArgs: string[] = [`--store=${store}`];

  // توجيه السكربت حسب العملية المطلوبة
  if (action === 'reprocess') {
    scriptName = 'reprocess_v2.js';
    scriptArgs = [`--store=${store}`];
  } else if (action === 'spy') {
    scriptName = 'spy_bot.js';
    scriptArgs = [`--store=${store}`];
  } else if (action === 'csv-sync') {
    scriptName = 'convert.js';
    scriptArgs = [store];
  } else {
    return new Response('Unknown utility action.\n', { status: 400 });
  }

  let childProcess: ChildProcessWithoutNullStreams | null = null;

  const stream = new ReadableStream({
    start(controller) {
      childProcess = spawn(process.execPath, [path.join(scriptsDir, scriptName), ...scriptArgs], {
        cwd: scriptsDir,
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

      childProcess.on('close', async (code: number) => {
        // في حالة الـ csv-sync، نشغل بعده مباشرة sync_sales.js لإكمال المزامنة
        if (action === 'csv-sync' && code === 0) {
          controller.enqueue(encoder.encode(`\n🔄 [STAGE 2] Running sync_sales.js for Store ${store}...\n`));
          const syncChild = spawn(process.execPath, [path.join(scriptsDir, 'sync_sales.js'), store], { cwd: scriptsDir, env: process.env });
          syncChild.stdout.on('data', d => controller.enqueue(encoder.encode(d.toString())));
          syncChild.stderr.on('data', d => controller.enqueue(encoder.encode(`[ERROR] ${d.toString()}`)));
          syncChild.on('close', c => {
            controller.enqueue(encoder.encode(`\n🏁 CSV Sales Sync completed with code: ${c}\n`));
            controller.close();
          });
        } else {
          controller.enqueue(encoder.encode(`\n🏁 Utility [${scriptName}] completed with code: ${code}\n`));
          controller.close();
        }
      });
    },
    cancel() {
      // 🛡️ قتل العملية في الويندوز فوراً إذا أوقف المستخدم البث
      if (childProcess && childProcess.pid) {
        console.log(`⚠️ Terminating Utility Process PID ${childProcess.pid} on Windows...`);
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