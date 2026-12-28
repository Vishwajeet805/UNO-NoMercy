'use client';
import Link from 'next/link';
import { Logo } from '@/components/Logo';
import { Icon } from '@/components/Icon';
export default function ErrorPage({reset}:{error:Error & {digest?:string};reset:()=>void}) {
  return <main className="center-shell" id="main-content">
    <Logo size="lg"/>
    <section className="panel join-panel">
      <p className="eyebrow"><Icon name="warning" size={16}/> Something went wrong</p>
      <h1 className="text-3xl mt-3 mb-3">Let’s try again.</h1>
      <p className="muted mb-5">The page couldn't load. Retry or return to the arena home.</p>
      <button className="btn btn-primary w-full" onClick={reset}>Retry</button>
      <Link href="/" className="btn btn-ghost w-full mt-3">Back to home</Link>
    </section>
  </main>;
}
