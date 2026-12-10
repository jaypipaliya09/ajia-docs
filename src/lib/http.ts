import { NextResponse } from "next/server";

export class HttpError extends Error {
    constructor(public status: number, message: string) {
        super(message);
    }
}

export async function withErrors(fn: () => Promise<Response>): Promise<Response> {
    try {
        return await fn();
    } catch (e) {
        if (e instanceof HttpError) {
            return NextResponse.json({ error: e.message }, { status: e.status });
        }
        console.error(e);
        return NextResponse.json({ error: "Something went wrong" }, { status: 500 });
    }
}

export async function readJson(req: Request): Promise<unknown> {
    const body = await req.json().catch(() => null);
    if (body === null) throw new HttpError(400, "Invalid JSON body");
    return body;
}