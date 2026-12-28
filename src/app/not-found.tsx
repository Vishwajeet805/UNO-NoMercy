import Link from 'next/link';
import { Logo } from '@/components/Logo';
import { Icon } from '@/components/Icon';

export default function NotFound() {
  return <main className="center-shell" id="main-content">
    <Logo size="lg"/>
    <section className="panel join-panel">
      <p className="eyebrow"><Icon name="warning" size={16}/> Page not found</p>
      <h1 className="text-3xl mt-3 mb-3">Wrong table.</h1>
      <p className="muted mb-5">This page doesn’t exist. Return home to create a room or enter an invite code.</p>
      <Link href="/" className="btn btn-primary w-full"><Icon name="back"/> Back to home</Link>
    </section>
  </main>;
}
