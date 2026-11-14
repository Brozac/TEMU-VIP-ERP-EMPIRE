export async function register() {
  if (process.env.NEXT_RUNTIME === 'nodejs') {
    const { startAutonomousEngine } = await import('./lib/autonomousEngine');
    startAutonomousEngine();
  }
}
