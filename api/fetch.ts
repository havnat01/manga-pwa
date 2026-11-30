import { runProxy } from './_shared.js';

export async function GET(request: Request): Promise<Response> {
  return runProxy(request);
}

export async function POST(request: Request): Promise<Response> {
  return runProxy(request);
}

export async function OPTIONS(request: Request): Promise<Response> {
  return runProxy(request);
}
