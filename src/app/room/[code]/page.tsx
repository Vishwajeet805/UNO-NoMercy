import type { Metadata } from 'next';
import RoomClient from '@/components/RoomClient';

export const metadata: Metadata = { title: 'UNO No Mercy — Room' };

export default async function RoomPage({ params }: { params: Promise<{ code: string }> }) {
  const { code } = await params;
  return <RoomClient key={code.trim().toUpperCase()} code={code.trim().toUpperCase().slice(0, 12)} />;
}
