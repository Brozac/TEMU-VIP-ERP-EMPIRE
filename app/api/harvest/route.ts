import { NextRequest } from 'next/server';
import { spawn, exec } from 'child_process';
import path from 'path';

// 🛡️ إجبار Next.js على استخدام Node.js Runtime
export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function GET(req: NextRequest) {
  const store = (req.nextUrl.searchParams.get('store') || 'B').toUpperCase();
  const mode = (req.nextUrl.searchParams.get('mode') || 'HYBRID').toUpperCase();
  
  const scriptsDir = path.join(process.cwd(), 'scripts'); 
  const encoder = new TextEncoder();

  let childProcess: any = null;

  // 🛡️ تجهيز الـ Arguments بدون أي فراغات فارغة تخرب الـ CLI
  const args = ['night_harvest_v2.js', `--store=${store}`];
  if (mode === 'HYBRID') {
    args.push('--hybrid');
  }

  const stream = new ReadableStream({
    start(controller) {
      // إطلاق السكربت مع shell: true لبيئة الويندوز
      childProcess = spawn('node', args, { 
        cwd: scriptsDir, 
        shell: true,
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

      // 🛡️ معالجة الخطأ لتفادي تعليق الداشبورد
      childProcess.on('error', (err: Error) => {
        controller.enqueue(encoder.encode(`\n❌ [LAUNCH ERROR]: ${err.message}\n`));
        controller.close();
      });

      childProcess.on('close', (code: number) => {
        controller.enqueue(encoder.encode(`\n🏁 Harvest finished with code: ${code}\n`));
        controller.close();
      });
    },
    cancel() {
      // 🛡️ تصفية شجرة العمليات بالكامل في الويندوز فوراً إذا توقف المستخدم
      if (childProcess && childProcess.pid) {
        console.log(`⚠️ Stream aborted. Killing Harvest PID ${childProcess.pid} on Windows...`);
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