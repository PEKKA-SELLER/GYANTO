import { useEffect, useState } from 'react'
import { useNavigate, useSearchParams } from 'react-router-dom'
import api from '../api/axios'
import { checkout, guestToken, pendingPayment } from '../api/checkout'
import { useAuth } from '../context/AuthContext'
import ProductCard from '../components/ProductCard'
import { ProductCardSkeleton } from '../components/Skeleton'
import GuestCheckoutModal from '../components/GuestCheckoutModal'

function cachedProducts() {
  try {
    const list = JSON.parse(localStorage.getItem('cached_products'))
    if (Array.isArray(list)) return list
  } catch {}
  return []
}

export default function Home() {
  const { user } = useAuth()
  const navigate = useNavigate()
  const [params, setParams] = useSearchParams()
  const search = params.get('q') || ''
  const filter = params.get('show') || 'All'
  const [products, setProducts] = useState(cachedProducts)
  const [status, setStatus] = useState('loading')
  const [attempt, setAttempt] = useState(0)
  const [purchasing, setPurchasing] = useState(null)
  const [modal, setModal] = useState(null)

  useEffect(() => {
    const controller = new AbortController()
    setStatus('loading')
    const timer = setTimeout(() => setStatus('slow'), 4500)
    api.get('/products', { signal: controller.signal, timeout: 55000 })
      .then(({ data }) => {
        if (!Array.isArray(data.products)) throw new Error()
        setProducts(data.products)
        setStatus('ready')
        try { localStorage.setItem('cached_products', JSON.stringify(data.products)) } catch {}
      })
      .catch(() => { if (!controller.signal.aborted) setStatus('error') })
      .finally(() => clearTimeout(timer))
    return () => { clearTimeout(timer); controller.abort() }
  }, [attempt])

  async function buy(product, details) {
    if (!user && !details && !pendingPayment(product._id)) return setModal(product)
    setModal(null)
    setPurchasing(product._id)
    const token = await checkout(product, details || { guestName: user?.name, guestEmail: user?.email }, user)
    setPurchasing(null)
    if (token) navigate('/product/' + product._id)
  }

  const filtered = products.filter(p => {
    const free = p.isFree || !p.price
    const matches = filter === 'All' || (filter === 'Free' && free) ||
      (filter === 'Paid' && !free) || (filter === 'My PDFs' && (guestToken(p._id) || pendingPayment(p._id)))
    return matches && (p.title + ' ' + p.description).toLowerCase().includes(search.trim().toLowerCase())
  })
  const loading = !products.length && ['loading', 'slow'].includes(status)

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-6 sm:py-10">
      {modal && <GuestCheckoutModal product={modal} onConfirm={info => buy(modal, info)} onClose={() => setModal(null)} />}
      <section className="relative isolate overflow-hidden rounded-3xl border border-indigo-300/20 bg-gradient-to-br from-[#303879] via-[#252958] to-[#191a38] p-6 sm:p-10 lg:px-14">
        <svg aria-hidden="true" viewBox="0 0 360 260" className="hidden lg:block absolute right-[4%] top-1/2 -translate-y-1/2 w-[32%] -z-10">
          <circle cx="180" cy="130" r="126" fill="#989aff" opacity=".13"/>
          <circle cx="180" cy="130" r="108" stroke="#b7baff" strokeDasharray="3 8" fill="none"/>
          {['#a295ff','#67dfc8','#ffbd75'].map((color,i) => (
            <g key={color} transform={`translate(${i===1?85:68} ${155-i*49}) rotate(${i===1?5:-7} 100 28)`}>
              <rect width="207" height="55" rx="10" fill="#111331" y="6"/>
              <rect width="207" height="55" rx="10" fill={color}/>
              <path d="M22 0v55m10 0V0m144 0v55" stroke="#151638" opacity=".35" strokeWidth="4"/>
              <rect x="54" y="15" width="97" height="25" rx="5" fill="#fff" opacity=".75"/>
              <path d="M72 28h60" stroke="#252958" strokeWidth="4" strokeLinecap="round"/>
            </g>
          ))}
          <path fill="#ffdc94" d="M42 54l5 17 17 5-17 5-5 17-5-17-17-5 17-5zm258 110 4 12 12 4-12 4-4 12-4-12-12-4 12-4z"/>
        </svg>
        <p className="text-xs font-bold tracking-[.2em] text-teal-200 mb-3">HELPDOST LIBRARY</p>
        <h1 className="text-3xl sm:text-5xl font-bold tracking-tight">Study notes &amp; ebooks</h1>
        <p className="text-indigo-100 mt-3 mb-6">Find a topic, download the PDF and study offline.</p>
        <label className="flex items-center bg-white text-slate-900 max-w-xl rounded-xl px-4 gap-3">
          <svg width="20" height="20" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true"><circle cx="8" cy="8" r="6"/><path d="M13 13l6 6"/></svg>
          <input type="search" aria-label="Search the library" placeholder="Search by title or topic" className="min-w-0 flex-1 py-3.5 placeholder-slate-500" value={search}
            onChange={e => setParams({ q: e.target.value, show: filter }, { replace: true })}/>
        </label>
        <p className="text-sm text-indigo-100 mt-4">No sign-up needed · One-time payments via Razorpay</p>
      </section>
      <div className="flex flex-wrap gap-3 justify-between items-center mt-8 mb-5">
        <h2 className="font-semibold text-xl" aria-live="polite">Browse PDFs {products.length > 0 && <span className="text-white/60 ml-1">{filtered.length}</span>}</h2>
        <div className="flex flex-wrap gap-1">
          {['All','Free','Paid','My PDFs'].map(label => <button key={label} aria-pressed={filter === label}
            onClick={() => setParams({ show: label, q: search }, { replace: true })}
            className="rounded-full px-3 sm:px-5 py-2.5 text-sm font-medium text-white/75 hover:bg-white/10 aria-pressed:bg-brand-600 aria-pressed:text-white">{label}</button>)}
        </div>
      </div>
      {filter === 'My PDFs' && <p className="text-white/70 mb-4">Guest purchases saved in this browser, including payments awaiting confirmation.</p>}
      {status === 'slow' && <p role="status" className="mb-4">Refreshing the library. This may take a moment…</p>}
      {status === 'error' && <p role="alert" className="mb-4 text-amber-200">{products.length ? 'Showing saved results. Prices may have changed.' : 'Could not load the library.'}
        <button className="underline ml-3" onClick={() => setAttempt(n => n + 1)}>Retry</button></p>}
      <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-6">
        {loading ? [1,2,3].map(i => <ProductCardSkeleton key={i}/>) : filtered.map((product,i) =>
          <ProductCard key={product._id} product={product} priority={i === 0} onBuy={buy} purchasing={purchasing}/>)}
      </div>
      {!loading && !filtered.length && status !== 'error' && <div className="text-center py-12 text-white/70">
        {products.length ? 'No matching PDFs.' : 'No PDFs available yet.'}
        {!!products.length && <button className="ml-3 underline" onClick={() => setParams({})}>Show all</button>}
      </div>}
    </div>
  )
}
