import { Link } from 'react-router-dom'
import { useState } from 'react'
import { guestToken, pendingPayment } from '../api/checkout'

export default function ProductCard({ product, priority, onBuy, purchasing }) {
  const { _id, title, description, price, coverImage } = product
  const [failed, setFailed] = useState(false)
  const free = product.isFree || !price
  const owned = guestToken(_id)
  const pending = pendingPayment(_id)
  const href = '/product/' + _id
  const cover = coverImage?.replace('/image/upload/', '/image/upload/c_limit,w_720,q_auto,f_auto/')
  return (
    <article className="rounded-2xl border border-white/10 bg-dark-800 overflow-hidden flex flex-col hover:border-brand-400/60">
      <Link to={href} className="group flex-1">
        <div className="h-52 bg-gradient-to-br from-dark-500 to-brand-950 flex items-center justify-center p-4">
          {cover && !failed ? (
            <img alt="" src={cover} loading={priority ? 'eager' : 'lazy'} decoding="async" onError={() => setFailed(true)}
              className="h-full max-w-full object-contain drop-shadow-xl transition-transform group-hover:scale-105"/>
          ) : (
            <div className="bg-brand-200 text-brand-950 border-l-8 border-brand-400 w-36 h-full rounded-r-lg p-3 shadow-xl -rotate-3">
              <span className="text-xs font-semibold">HelpDost / PDF</span>
              <p className="font-bold leading-tight line-clamp-4 break-words mt-5">{title}</p>
            </div>
          )}
        </div>
        <div className="p-5">
          <h3 className="text-lg font-bold line-clamp-2 group-hover:text-brand-300 break-words">{title}</h3>
          <p className="text-white/70 text-sm leading-relaxed line-clamp-2 mt-2">{description}</p>
        </div>
      </Link>
      <div className="flex items-center flex-wrap gap-3 justify-between px-5 pb-5">
        <Link to={href} className="text-brand-300 text-sm py-3 hover:underline">View details</Link>
        {owned || free ? <Link className="btn-primary text-sm px-4" to={href}>{owned ? 'Open PDF' : 'Get free PDF'}</Link> :
          <button className="btn-primary text-sm px-4" disabled={!!purchasing} onClick={() => onBuy(product)}>
            {purchasing === _id ? 'Processing…' : pending ? 'Retry verification' : 'Buy PDF · ₹' + price}
          </button>}
      </div>
    </article>
  )
}
