import React from 'react';
export default function ErrorScreen({ onRetry }) {
  const supportEmail = import.meta.env.VITE_SUPPORT_EMAIL;
  const validEmail = typeof supportEmail === 'string' && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(supportEmail);
  return <section role="alert" className="mx-auto my-8 w-full max-w-xl rounded-xl border border-red-200 bg-white p-4 shadow-sm">
    <h1 className="text-2xl md:text-3xl font-bold leading-tight tracking-tight text-slate-900">This page could not be displayed</h1>
    <p className="mt-3 text-slate-600">Try again. If the problem continues, contact your workspace administrator.</p>
    <button type="button" onClick={onRetry} className="mt-5 rounded-md bg-blue-700 px-4 py-2 font-medium text-white hover:bg-blue-800 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500">Try Again</button>
    <p className="mt-4 text-sm text-slate-600">Support: {validEmail ? <a className="underline" href={`mailto:${supportEmail}`}>{supportEmail}</a> : 'your workspace administrator (support email is not configured)'}</p>
  </section>;
}
