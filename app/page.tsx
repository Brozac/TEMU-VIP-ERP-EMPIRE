import { redirect } from 'next/navigation';

export default function Home() {
  // توجيه أي شخص يدخل للموقع مباشرة إلى لوحة التحكم نتاع Temu
  redirect('/dashboard');
}