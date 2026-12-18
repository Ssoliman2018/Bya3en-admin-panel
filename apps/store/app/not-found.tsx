import Link from 'next/link';

export default function NotFound() {
  return (
    <div
      className="card stack"
      style={{ maxWidth: 460, margin: '20px auto', textAlign: 'center' }}
    >
      <h1>الصفحة دي مش موجودة</h1>
      <p className="muted" style={{ margin: 0 }}>
        يمكن المنتج اتشال أو اللينك فيه غلطة.
      </p>
      <Link href="/" className="btn">
        شوف المنتجات
      </Link>
    </div>
  );
}
