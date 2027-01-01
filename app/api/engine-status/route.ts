import { NextResponse } from 'next/server';
import { getEngineStatus, toggleEnginePause } from '@/lib/autonomousEngine';

export async function GET() {
  return NextResponse.json(getEngineStatus());
}

export async function POST(req: Request) {
  let body: { isPaused?: unknown };
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: 'Invalid JSON body.' }, { status: 400 });
  }
  if (typeof body?.isPaused !== 'boolean') {
    return NextResponse.json({ error: 'isPaused must be a boolean.' }, { status: 400 });
  }
  try {
    return NextResponse.json(await toggleEnginePause(body.isPaused));
  } catch (error) {
    console.error('Failed to update autonomous engine state:', error);
    return NextResponse.json({ error: 'Failed to persist automation state.' }, { status: 500 });
  }
}
