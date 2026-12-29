import api from './axios'
import toast from 'react-hot-toast'

let scriptPromise
function loadCheckout() {
  if (window.Razorpay) return Promise.resolve()
  if (!scriptPromise) {
    scriptPromise = new Promise((resolve, reject) => {
      const script = document.createElement('script')
      const timer = setTimeout(() => script.onerror(), 20000)
      script.src = 'https://checkout.razorpay.com/v1/checkout.js'
      script.onload = () => { clearTimeout(timer); resolve() }
      script.onerror = () => {
        clearTimeout(timer)
        script.remove()
        scriptPromise = null
        reject(new Error('Could not load Razorpay. Check your connection and retry.'))
      }
      document.head.append(script)
    })
  }
  return scriptPromise
}

export function pendingPayment(id) {
  try {
    const proof = sessionStorage.getItem('verify_' + id)
    return JSON.parse(proof)?.productId === id ? proof : null
  } catch { return null }
}

export function guestToken(id) {
  try { return localStorage.getItem('dl_token_' + id) } catch { return null }
}

export async function checkout(product, buyer, user) {
  const productId = product._id
  try {
    let proof = pendingPayment(productId)
    if (!proof) {
      // Ensure this tab can retain proof before opening the payment window.
      if (!user) {
        localStorage.setItem('checkout_test', '1')
        localStorage.removeItem('checkout_test')
      }
      sessionStorage.setItem('checkout_test', '1')
      sessionStorage.removeItem('checkout_test')
      const [result] = await Promise.all([
        api.post('/payment/create-order', { productId, ...buyer }, { timeout: 45000 }),
        loadCheckout(),
      ])
      const order = result.data
      if (order.free || Number(order.amount) !== Math.round(product.price * 100)) {
        throw new Error('Price changed. Refresh to see the latest price.')
      }
      const response = await new Promise(resolve => {
        new window.Razorpay({
          key: order.keyId, amount: order.amount, currency: order.currency,
          name: 'HelpDost', description: order.productName, order_id: order.orderId,
          prefill: { name: buyer.guestName, email: buyer.guestEmail },
          theme: { color: '#5456e8' },
          handler: resolve,
          modal: { ondismiss: () => resolve(null) },
        }).open()
      })
      if (!response) return
      proof = JSON.stringify({ ...response, productId })
      sessionStorage.setItem('verify_' + productId, proof)
    }
    const { data } = await api.post('/payment/verify', JSON.parse(proof), { timeout: 30000 })
    if (!user) localStorage.setItem('dl_token_' + productId, data.downloadToken)
    sessionStorage.removeItem('verify_' + productId)
    toast.success('Payment confirmed. Your PDF is ready.')
    return data.downloadToken
  } catch (error) {
    if (error instanceof DOMException && !pendingPayment(productId)) {
      toast.error('Allow browser storage before checking out.')
    } else if (pendingPayment(productId)) {
      const payment = JSON.parse(pendingPayment(productId))
      toast.error('Keep this tab open and retry verification. Do not pay again. Payment ID ' + payment.razorpay_payment_id, { duration: 10000 })
    } else {
      toast.error(error.response?.data?.message || error.message || 'Checkout unavailable. Please retry.')
    }
  }
}
