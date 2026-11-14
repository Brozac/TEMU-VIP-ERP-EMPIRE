import { NextResponse } from 'next/server';
import { getEngineStatus, toggleEnginePause } from '@/lib/autonomousEngine';

export async function GET() {
  return NextResponse.json(getEngineStatus());
}

export async function POST(req: Request) {
  const { isPaused } = await req.json();
  return NextResponse.json(toggleEnginePause(Boolean(isPaused)));
}
