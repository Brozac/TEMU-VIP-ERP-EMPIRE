import { NextRequest, NextResponse } from 'next/server';
import { SESSION_COOKIE, verifySessionToken } from '@/lib/auth';

const publicApiPaths = new Set(['/api/auth/login', '/api/auth/logout']);

export function proxy(request: NextRequest) {
  const pathname = request.nextUrl.pathname;
  if (publicApiPaths.has(pathname)) return NextResponse.next();

  const session = request.cookies.get(SESSION_COOKIE)?.value;
  if (verifySessionToken(session)) return NextResponse.next();

  if (pathname.startsWith('/api/')) {
    return NextResponse.json({ error: 'Authentication required' }, { status: 401 });
  }

  return NextResponse.redirect(new URL('/login', request.url));
}

export const config = {
  matcher: ['/dashboard/:path*', '/api/:path*'],
};
