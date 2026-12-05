import { NextResponse } from 'next/server';

export async function GET(request) {
    try {
        const { searchParams } = new URL(request.url);
        const queryString = searchParams.toString();

        const response = await fetch(`${process.env.GOOGLE_SCRIPT_URL}?${queryString}`, {
            cache: 'no-store'
        });
        const data = await response.json();

        return NextResponse.json(data);
    } catch (error) {
        return NextResponse.json({ result: "error", message: "Gagal fetch GET" }, { status: 500 });
    }
}

export async function POST(request) {
    try {
        const body = await request.json();

        const response = await fetch(process.env.GOOGLE_SCRIPT_URL, {
            method: 'POST',
            headers: { 'Content-Type': 'text/plain;charset=utf-8' },
            body: JSON.stringify(body),
            redirect: 'follow',
            cache: 'no-store'
        });

        const data = await response.json();
        return NextResponse.json(data);
    } catch (error) {
        return NextResponse.json({ result: "error", message: "Gagal fetch POST" }, { status: 500 });
    }
}