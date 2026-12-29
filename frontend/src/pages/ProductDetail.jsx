import { useEffect, useState } from 'react'
import { useParams, useNavigate } from 'react-router-dom'
import api from '../api/axios'
import { ProductDetailSkeleton } from '../components/Skeleton'
import toast from 'react-hot-toast'
import { useAuth } from '../context/AuthContext'
import GuestCheckoutModal from '../components/GuestCheckoutModal'

import { checkout, guestToken, pendingPayment } from '../api/checkout'

const ProductDetail = () => {
  const { id } = useParams()
  const { user } = useAuth()
  const navigate = useNavigate()

  const [product, setProduct] = useState(() => {
    try {
      const cached = localStorage.getItem('cached_products')
      if (cached) {
        const list = JSON.parse(cached)
        return list.find((p) => p._id === id) || null
      }
    } catch {
      return null
    }
    return null
  })
  const [downloadToken, setDownloadToken] = useState(() => guestToken(id))
  const [owned, setOwned] = useState(false)
  const [loading, setLoading] = useState(!product)
  const [error, setError] = useState(false)
  const [attempt, setAttempt] = useState(0)
  const [purchasing, setPurchasing] = useState(false)
  const [downloading, setDownloading] = useState(false)
  const [showModal, setShowModal] = useState(false)
  const purchased = owned || downloadToken || product?.isFree || product?.price === 0

  useEffect(() => {
    let active = true
    setError(false)
    setOwned(false)
    setLoading(!product)
    const tasks = [api.get('/products/' + id, { timeout: 55000 })]
    if (user) tasks.push(api.get('/download/purchases/check/' + id, { timeout: 55000 }))
    Promise.all(tasks).then(([details, access]) => {
      if (!active) return
      setProduct(details.data.product)
      setOwned(!!access?.data.purchased)
    }).catch(() => { if (active) setError(true) })
      .finally(() => { if (active) setLoading(false) })
    return () => { active = false }
  }, [id, user, attempt])

  const handleBuy = () => {
    if (!user && !pendingPayment(id)) return setShowModal(true)
    processBuy({ guestName: user?.name, guestEmail: user?.email })
  }

  const processBuy = async buyer => {
    setShowModal(false)
    setPurchasing(true)
    const token = await checkout(product, buyer, user)
    if (token) setDownloadToken(token)
    setPurchasing(false)
  }

  const handleDownload = async () => {
    setDownloading(true)
    try {
      const res = await api.get('/download/' + id, {
        responseType: 'blob',
        headers: downloadToken ? { 'X-Download-Token': downloadToken } : {},
      })

      if (await res.data.slice(0, 5).text() !== '%PDF-') throw new Error('Invalid PDF')
      const blobUrl = window.URL.createObjectURL(res.data)
      const a = document.createElement('a')
      a.href = blobUrl
      a.download = `${product.title || 'ebook'}.pdf`
      document.body.appendChild(a)
      a.click()
      document.body.removeChild(a)
      setTimeout(() => window.URL.revokeObjectURL(blobUrl), 10000)
      
      toast.success('Download started.')
    } catch (err) {
      if (err.response?.status === 403 && downloadToken) {
        localStorage.removeItem('dl_token_' + id)
        setDownloadToken(null)
        toast.error('Access could not be confirmed. Keep your payment ID and contact the seller.')
      } else toast.error('Download failed. Please retry.')
    } finally {
      setDownloading(false)
    }
  }

  if (loading) return <ProductDetailSkeleton />
  if (error || !product) return (
    <div className="text-center py-16">
      <p role="alert">Could not load this PDF.</p>
      <button className="btn-secondary mt-4" onClick={() => setAttempt(n => n + 1)}>Retry</button>
    </div>
  )

  return (
    <>
    {showModal && (
      <GuestCheckoutModal
        product={product}
        onConfirm={processBuy}
        onClose={() => setShowModal(false)}
      />
    )}
    <div className="max-w-5xl mx-auto px-4 sm:px-6 lg:px-8 py-12 animate-fade-in">
      <button
        onClick={() => navigate('/')}
        className="flex items-center gap-2 text-white/50 hover:text-white transition-colors mb-8 group"
      >
        <svg className="w-5 h-5 group-hover:-translate-x-1 transition-transform" fill="none" stroke="currentColor" viewBox="0 0 24 24">
          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M15 19l-7-7 7-7" />
        </svg>
        Back to Browse
      </button>

      <div className="grid lg:grid-cols-5 gap-8">
        {/* Cover */}
        <div className="lg:col-span-2">
          <div className="glass-card overflow-hidden rounded-2xl h-48 lg:h-auto lg:aspect-[3/4] flex items-center justify-center bg-dark-700">
            {product.coverImage ? (
              <img src={product.coverImage} alt={product.title} className="w-full h-full object-contain" />
            ) : (
              <div className="flex flex-col items-center gap-3 text-white/20">
                <svg className="w-24 h-24" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1} d="M12 6.253v13m0-13C10.832 5.477 9.246 5 7.5 5S4.168 5.477 3 6.253v13C4.168 18.477 5.754 18 7.5 18s3.332.477 4.5 1.253m0-13C13.168 5.477 14.754 5 16.5 5c1.747 0 3.332.477 4.5 1.253v13C19.832 18.477 18.247 18 16.5 18c-1.746 0-3.332.477-4.5 1.253" />
                </svg>
                <span className="text-sm">No Cover</span>
              </div>
            )}
          </div>
        </div>

        {/* Info */}
        <div className="lg:col-span-3 flex flex-col gap-6">
          <div>
            <div className="flex items-center gap-2 mb-3">
              {product.isFree || product.price === 0 ? (
                <span className="badge-free">FREE</span>
              ) : (
                <span className="badge-paid">PDF</span>
              )}
            </div>
            <h1 className="text-3xl sm:text-4xl font-bold text-white mb-4">{product.title}</h1>
            <p className="whitespace-pre-line text-white/75 text-base leading-relaxed">{product.description}</p>
          </div>

          {/* Price box */}
          <div className="glass-card p-6 flex items-center justify-between">
            <div>
              <p className="text-white/40 text-sm">Price</p>
              <p className="text-4xl font-bold text-white mt-1">
                {product.isFree || product.price === 0 ? (
                  <span className="text-emerald-400">Free</span>
                ) : (
                  <>₹{product.price}</>
                )}
              </p>
            </div>
            <div className="flex items-center gap-2">
              <svg className="w-5 h-5 text-emerald-400" fill="currentColor" viewBox="0 0 20 20">
                <path fillRule="evenodd" d="M10 18a8 8 0 100-16 8 8 0 000 16zm3.707-9.293a1 1 0 00-1.414-1.414L9 10.586 7.707 9.293a1 1 0 00-1.414 1.414l2 2a1 1 0 001.414 0l4-4z" clipRule="evenodd" />
              </svg>
              <span className="text-white/50 text-sm">Instant Download</span>
            </div>
          </div>

          {/* Action */}
          {purchased ? (
            <button
              onClick={handleDownload}
              disabled={downloading}
              className="btn-primary w-full text-base py-4"
            >
              {downloading ? (
                <>
                  <svg className="w-5 h-5 animate-spin" fill="none" viewBox="0 0 24 24">
                    <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4" />
                    <path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4z" />
                  </svg>
                  Downloading...
                </>
              ) : (
                <>
                  <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M4 16v1a3 3 0 003 3h10a3 3 0 003-3v-1m-4-4l-4 4m0 0l-4-4m4 4V4" />
                  </svg>
                  Download PDF
                </>
              )}
            </button>
          ) : (
            <button
              onClick={handleBuy}
              disabled={purchasing || loading}
              className="btn-primary w-full text-base py-4"
            >
              {purchasing ? (
                <>
                  <svg className="w-5 h-5 animate-spin" fill="none" viewBox="0 0 24 24">
                    <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4" />
                    <path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4z" />
                  </svg>
                  Processing...
                </>
              ) : product.isFree || product.price === 0 ? (
                'Get for Free'
              ) : (
                pendingPayment(id) ? 'Retry verification' : `Buy PDF for ₹${product.price}`
              )}
            </button>
          )}

          <p className="text-white/70 text-sm leading-relaxed">
            {purchased ? 'Save the PDF to your device for offline access.' :
              pendingPayment(id) ? 'Payment ID ' + JSON.parse(pendingPayment(id)).razorpay_payment_id + '. Retry verification without paying again.' :
              'Pay once via Razorpay. Download your PDF here after payment confirmation.'}
          </p>
        </div>
      </div>
    </div>
    </>
  )
}

export default ProductDetail
