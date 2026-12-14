import React, { useCallback, useEffect, useMemo, useState } from 'react'
import { useNavigate, useParams } from 'react-router-dom'
import {
  AlertTriangle,
  CheckCircle2,
  Eye,
  Loader2,
  Lock,
  Plus,
  Save,
  ShieldCheck,
  Trash2,
  Unlock,
} from 'lucide-react'
import { MatchStatusBadge } from '../components/StatusBadge'
import { api, formatCurrency, formatError, resolveMediaUrl } from '../lib/api'

function computeLineStatus(line) {
  if (!line.product_name_snapshot || !line.product_name_snapshot.trim()) {
    return { status: line.match_status === 'unreadable' ? 'unreadable' : 'product_not_found', resolved: false }
  }
  if (!line.quantity || Number(line.quantity) <= 0) {
    return { status: 'missing_information', resolved: false }
  }
  if (line.available_variants && line.available_variants.length > 1 && !line.matched_variant_id && !line.size_snapshot) {
    return { status: 'missing_information', resolved: false }
  }
  if (line.match_status === 'needs_confirmation' && !line.user_confirmed_line) {
    return { status: 'needs_confirmation', resolved: false }
  }
  if (line.match_status === 'unreadable' && !line.was_manually_edited) {
    return { status: 'unreadable', resolved: false }
  }
  if (line.match_status === 'product_not_found' && !line.was_manually_edited && !line.matched_product_id) {
    return { status: 'product_not_found', resolved: false }
  }
  return { status: 'matched', resolved: true }
}

export default function OrderReviewPage() {
  const { jobId } = useParams()
  const navigate = useNavigate()
  const isManualMode = jobId === 'manual'

  const [job, setJob] = useState(null)
  const [products, setProducts] = useState([])
  const [lines, setLines] = useState([])
  const [showEnhanced, setShowEnhanced] = useState(false)
  const [allowPriceOverride, setAllowPriceOverride] = useState(false)

  const [customerName, setCustomerName] = useState('')
  const [customerPhone, setCustomerPhone] = useState('')
  const [shopNote, setShopNote] = useState('')
  const [discountAmount, setDiscountAmount] = useState(0)

  const [loading, setLoading] = useState(true)
  const [submitting, setSubmitting] = useState(false)
  const [error, setError] = useState('')

  const loadData = useCallback(async () => {
    setLoading(true)
    setError('')
    try {
      const prodPromise = api.get('/api/products?page=1&page_size=200')
      const jobPromise = isManualMode ? Promise.resolve(null) : api.get(`/api/ai/jobs/${jobId}`)
      const [prodRes, jobRes] = await Promise.all([prodPromise, jobPromise])

      const allProducts = prodRes.data.items || []
      setProducts(allProducts)

      if (jobRes) {
        const jobData = jobRes.data
        setJob(jobData)
        const initialLines = (jobData.items || []).map((item, idx) => ({
          id: `line-${idx}-${Date.now()}`,
          line_number: item.line_number || idx + 1,
          original_text: item.original_text,
          extracted_product_name: item.extracted_product_name,
          extracted_size: item.extracted_size,
          extracted_unit: item.extracted_unit,
          additional_notes: item.additional_notes,
          matched_product_id: item.matched_product_id,
          matched_variant_id: item.matched_variant_id,
          product_name_snapshot: item.matched_product_name || item.extracted_product_name || '',
          size_snapshot: item.matched_size || item.extracted_size || '',
          sku_snapshot: item.sku || '',
          quantity: item.quantity ?? '',
          unit: item.unit || 'pack',
          unit_price: item.unit_price ?? 0,
          confidence: item.confidence ?? 0,
          match_status: item.match_status,
          match_reason: item.match_reason,
          is_resolved: item.is_resolved,
          was_manually_edited: false,
          user_confirmed_line: item.match_status === 'matched',
          candidates: item.candidates || [],
          available_variants: item.available_variants || [],
        }))
        setLines(initialLines)
      } else {
        setLines([
          {
            id: `manual-${Date.now()}`,
            line_number: 1,
            original_text: 'Manual entry',
            matched_product_id: null,
            matched_variant_id: null,
            product_name_snapshot: '',
            size_snapshot: '',
            sku_snapshot: '',
            quantity: 1,
            unit: 'pack',
            unit_price: 0,
            confidence: 1,
            match_status: 'missing_information',
            match_reason: 'Select a product from the catalogue.',
            is_resolved: false,
            was_manually_edited: true,
            user_confirmed_line: false,
            candidates: [],
            available_variants: [],
          },
        ])
      }
    } catch (err) {
      setError(formatError(err, 'Failed to load order review workspace.'))
    } finally {
      setLoading(false)
    }
  }, [jobId, isManualMode])

  useEffect(() => {
    loadData()
  }, [loadData])

  const updateLine = (lineId, updater) => {
    setLines((prev) =>
      prev.map((line) => {
        if (line.id !== lineId) return line
        const updated = typeof updater === 'function' ? updater(line) : { ...line, ...updater }
        const check = computeLineStatus(updated)
        return {
          ...updated,
          match_status: check.status,
          is_resolved: check.resolved,
        }
      })
    )
  }

  const handleSelectProduct = (lineId, productIdStr) => {
    const pid = Number(productIdStr)
    const prod = products.find((p) => p.id === pid)
    if (!prod) return
    const variants = prod.variants || []
    const singleOrDefault = variants.length === 1 ? variants[0] : null

    updateLine(lineId, (line) => ({
      ...line,
      matched_product_id: prod.id,
      product_name_snapshot: prod.name,
      available_variants: variants,
      matched_variant_id: singleOrDefault ? singleOrDefault.id : null,
      size_snapshot: singleOrDefault ? singleOrDefault.size_label : '',
      sku_snapshot: singleOrDefault ? singleOrDefault.sku : prod.sku,
      unit_price: singleOrDefault ? Number(singleOrDefault.unit_price) : Number(prod.base_price),
      unit: singleOrDefault ? singleOrDefault.packaging_type : prod.default_unit,
      was_manually_edited: true,
      user_confirmed_line: true,
      match_reason:
        variants.length > 1 && !singleOrDefault
          ? 'Please select the pack size variant.'
          : 'Product linked from catalogue.',
    }))
  }

  const handleSelectVariant = (lineId, variantIdStr) => {
    const vid = Number(variantIdStr)
    updateLine(lineId, (line) => {
      const variant = (line.available_variants || []).find((v) => v.id === vid)
      if (!variant) return line
      return {
        ...line,
        matched_variant_id: variant.id,
        size_snapshot: variant.size_label,
        sku_snapshot: variant.sku,
        unit_price: Number(variant.unit_price),
        unit: variant.packaging_type || line.unit,
        was_manually_edited: true,
        user_confirmed_line: true,
        match_reason: 'Variant confirmed.',
      }
    })
  }

  const handleAcceptSuggestion = (lineId, candidate) => {
    const prod = products.find((p) => p.id === candidate.product_id)
    const variants = prod?.variants || candidate.variants || []
    const single = variants.length === 1 ? variants[0] : null
    updateLine(lineId, (line) => ({
      ...line,
      matched_product_id: candidate.product_id,
      product_name_snapshot: candidate.product_name,
      available_variants: variants,
      matched_variant_id: single ? single.id : candidate.variant_id || null,
      size_snapshot: single ? single.size_label : candidate.size_label || '',
      sku_snapshot: single ? single.sku : candidate.sku || '',
      unit_price: single ? Number(single.unit_price) : Number(candidate.unit_price || 0),
      was_manually_edited: true,
      user_confirmed_line: true,
    }))
  }

  const handleAddManualLine = () => {
    setLines((prev) => [
      ...prev,
      {
        id: `manual-${Date.now()}-${prev.length}`,
        line_number: prev.length + 1,
        original_text: 'Manual item added',
        matched_product_id: null,
        matched_variant_id: null,
        product_name_snapshot: '',
        size_snapshot: '',
        sku_snapshot: '',
        quantity: 1,
        unit: 'pack',
        unit_price: 0,
        confidence: 1,
        match_status: 'missing_information',
        match_reason: 'Select product and pack size.',
        is_resolved: false,
        was_manually_edited: true,
        user_confirmed_line: false,
        candidates: [],
        available_variants: [],
      },
    ])
  }

  const handleRemoveLine = (lineId) => {
    setLines((prev) => prev.filter((l) => l.id !== lineId))
  }

  const summary = useMemo(() => {
    const total = lines.length
    const matched = lines.filter((l) => l.is_resolved).length
    const needsConfirm = lines.filter(
      (l) => !l.is_resolved && (l.match_status === 'needs_confirmation' || l.match_status === 'missing_information')
    ).length
    const unmatched = lines.filter(
      (l) => !l.is_resolved && (l.match_status === 'product_not_found' || l.match_status === 'unreadable')
    ).length
    const subtotal = lines.reduce(
      (acc, l) => acc + Number(l.quantity || 0) * Number(l.unit_price || 0),
      0
    )
    const finalTotal = Math.max(0, subtotal - Number(discountAmount || 0))
    const allResolved = total > 0 && lines.every((l) => l.is_resolved && Number(l.quantity) > 0)
    return { total, matched, needsConfirm, unmatched, subtotal, finalTotal, allResolved }
  }, [lines, discountAmount])

  const handleSaveOrder = async (confirmImmediately) => {
    if (lines.length === 0) {
      setError('Add at least one order line before saving.')
      return
    }
    if (confirmImmediately && !summary.allResolved) {
      setError('Resolve all highlighted lines before confirming the final order.')
      return
    }
    setSubmitting(true)
    setError('')
    try {
      const payload = {
        document_id: job?.document_id || null,
        ai_result_id: job?.job_id || null,
        customer_name: customerName || null,
        customer_phone: customerPhone || null,
        shop_note: shopNote || null,
        discount_amount: Number(discountAmount || 0),
        tax_amount: 0,
        confirm_immediately: confirmImmediately,
        items: lines.map((l, idx) => ({
          line_number: idx + 1,
          original_text: l.original_text || l.product_name_snapshot || 'Manual line',
          extracted_product_name: l.extracted_product_name || null,
          extracted_size: l.extracted_size || null,
          extracted_unit: l.extracted_unit || null,
          additional_notes: l.additional_notes || null,
          product_id: l.matched_product_id || null,
          variant_id: l.matched_variant_id || null,
          product_name_snapshot: l.product_name_snapshot || 'Custom Item',
          size_snapshot: l.size_snapshot || null,
          sku_snapshot: l.sku_snapshot || null,
          quantity: Number(l.quantity || 1),
          unit: l.unit || 'pack',
          unit_price: Number(l.unit_price || 0),
          confidence: Number(l.confidence || 0),
          match_status: l.match_status,
          is_resolved: Boolean(l.is_resolved),
          was_manually_edited: Boolean(l.was_manually_edited),
        })),
      }
      const { data } = await api.post('/api/orders', payload)
      navigate(`/orders/${data.id}`)
    } catch (err) {
      setError(formatError(err, 'Unable to save order.'))
    } finally {
      setSubmitting(false)
    }
  }

  if (loading) {
    return (
      <div className="flex items-center justify-center py-20">
        <Loader2 className="h-7 w-7 animate-spin text-emerald-800" />
      </div>
    )
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-xl sm:text-2xl font-extrabold text-slate-900 tracking-tight">
            {isManualMode ? 'Manual Order Entry' : 'Verify & Confirm Handwritten Order'}
          </h1>
          <p className="text-sm text-slate-500 mt-0.5">
            Review every AI-matched item against the original slip. Confirmation is locked until all ambiguities are resolved.
          </p>
        </div>

        <button
          type="button"
          onClick={() => setAllowPriceOverride((v) => !v)}
          className={`inline-flex items-center gap-2 rounded-xl border px-3.5 py-2 text-xs font-semibold transition-colors self-start ${
            allowPriceOverride
              ? 'bg-amber-50 border-amber-300 text-amber-900'
              : 'bg-white border-slate-200 text-slate-700 hover:bg-slate-50'
          }`}
        >
          {allowPriceOverride ? <Unlock className="h-3.5 w-3.5" /> : <Lock className="h-3.5 w-3.5" />}
          {allowPriceOverride ? 'Price Override Enabled' : 'Authorize Price Edit'}
        </button>
      </div>

      {error && (
        <div className="rounded-2xl bg-rose-50 border border-rose-200 p-4 text-sm text-rose-700 flex items-center gap-2">
          <AlertTriangle className="h-4 w-4 shrink-0" />
          <span>{error}</span>
        </div>
      )}

      {/* Two-Column Desktop Layout / Stacked Mobile */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Left: Original Image + Extracted Text */}
        {!isManualMode && job && (
          <div className="lg:col-span-5 space-y-4 lg:sticky lg:top-20">
            <div className="bg-white rounded-2xl border border-slate-200/90 p-4 shadow-card space-y-3">
              <div className="flex items-center justify-between">
                <h2 className="text-sm font-bold text-slate-900">Handwritten Source Image</h2>
                {job.processed_image_url && (
                  <button
                    type="button"
                    onClick={() => setShowEnhanced((v) => !v)}
                    className="inline-flex items-center gap-1.5 text-xs font-semibold text-emerald-800 hover:underline"
                  >
                    <Eye className="h-3.5 w-3.5" />
                    {showEnhanced ? 'View Original' : 'View AI Enhanced'}
                  </button>
                )}
              </div>
              <div className="rounded-xl bg-slate-100 border border-slate-200 overflow-hidden">
                <img
                  src={resolveMediaUrl(showEnhanced && job.processed_image_url ? job.processed_image_url : job.image_url)}
                  alt="Handwritten order source"
                  className="w-full max-h-[420px] object-contain"
                />
              </div>
              {job.raw_extracted_text && (
                <div>
                  <div className="text-xs font-semibold text-slate-600 mb-1">Raw AI Transcription</div>
                  <pre className="rounded-xl bg-slate-50 border border-slate-200 p-3 text-xs font-mono text-slate-700 whitespace-pre-wrap max-h-40 overflow-y-auto">
                    {job.raw_extracted_text}
                  </pre>
                </div>
              )}
            </div>
          </div>
        )}

        {/* Right: Editable Structured Order Table */}
        <div className={`${isManualMode ? 'lg:col-span-12' : 'lg:col-span-7'} space-y-5`}>
          {/* Summary Strip */}
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
            <div className="bg-white rounded-xl border border-slate-200 p-3">
              <div className="text-[11px] font-semibold text-slate-500">Total Lines</div>
              <div className="text-lg font-extrabold text-slate-900">{summary.total}</div>
            </div>
            <div className="bg-white rounded-xl border border-emerald-200 p-3">
              <div className="text-[11px] font-semibold text-emerald-700">Resolved / Matched</div>
              <div className="text-lg font-extrabold text-emerald-900">{summary.matched}</div>
            </div>
            <div className="bg-white rounded-xl border border-amber-200 p-3">
              <div className="text-[11px] font-semibold text-amber-700">Needs Confirmation</div>
              <div className="text-lg font-extrabold text-amber-800">{summary.needsConfirm}</div>
            </div>
            <div className="bg-white rounded-xl border border-rose-200 p-3">
              <div className="text-[11px] font-semibold text-rose-700">Unmatched / Unclear</div>
              <div className="text-lg font-extrabold text-rose-800">{summary.unmatched}</div>
            </div>
          </div>

          {/* Line Items */}
          <div className="bg-white rounded-2xl border border-slate-200/90 shadow-card overflow-hidden">
            <div className="px-5 py-4 border-b border-slate-100 flex items-center justify-between">
              <h2 className="text-sm font-bold text-slate-900">Structured Order Lines</h2>
              <button
                type="button"
                onClick={handleAddManualLine}
                className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-50 hover:bg-emerald-100 text-emerald-900 px-3 py-1.5 text-xs font-semibold transition-colors"
              >
                <Plus className="h-3.5 w-3.5" />
                Add Missing Line
              </button>
            </div>

            <div className="divide-y divide-slate-100">
              {lines.map((line, index) => {
                const lineTotal = Number(line.quantity || 0) * Number(line.unit_price || 0)
                return (
                  <div
                    key={line.id}
                    className={`p-4 sm:p-5 space-y-3 transition-colors ${
                      line.is_resolved ? 'bg-white' : 'bg-amber-50/30'
                    }`}
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex items-center gap-2 min-w-0">
                        <span className="h-6 w-6 rounded-lg bg-slate-100 text-slate-700 text-xs font-bold flex items-center justify-center shrink-0">
                          {index + 1}
                        </span>
                        <span className="font-mono text-xs text-slate-600 truncate">
                          &ldquo;{line.original_text}&rdquo;
                        </span>
                      </div>

                      <div className="flex items-center gap-2">
                        <span className="text-[11px] font-mono text-slate-500">
                          {Math.round(Number(line.confidence || 0) * 100)}% conf
                        </span>
                        <MatchStatusBadge status={line.match_status} />
                        <button
                          type="button"
                          onClick={() => handleRemoveLine(line.id)}
                          title="Remove line"
                          className="p-1.5 rounded-lg text-slate-400 hover:text-rose-600 hover:bg-rose-50"
                        >
                          <Trash2 className="h-4 w-4" />
                        </button>
                      </div>
                    </div>

                    {line.match_reason && !line.is_resolved && (
                      <div className="text-xs text-amber-800 bg-amber-50 border border-amber-200/80 rounded-xl px-3 py-2 flex flex-wrap items-center justify-between gap-2">
                        <span>{line.match_reason}</span>
                        {line.match_status === 'needs_confirmation' && line.matched_product_id && (
                          <button
                            type="button"
                            onClick={() =>
                              updateLine(line.id, { user_confirmed_line: true, was_manually_edited: true })
                            }
                            className="inline-flex items-center gap-1 rounded-lg bg-emerald-900 text-white px-2.5 py-1 text-[11px] font-semibold"
                          >
                            <CheckCircle2 className="h-3 w-3" />
                            Confirm Match
                          </button>
                        )}
                      </div>
                    )}

                    {/* Quick Candidate Suggestions */}
                    {!line.is_resolved && line.candidates && line.candidates.length > 0 && (
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span className="text-[11px] font-medium text-slate-500">Suggestions:</span>
                        {line.candidates.map((cand) => (
                          <button
                            key={cand.product_id}
                            type="button"
                            onClick={() => handleAcceptSuggestion(line.id, cand)}
                            className="text-[11px] font-medium px-2.5 py-1 rounded-lg border border-emerald-200 bg-emerald-50/70 hover:bg-emerald-100 text-emerald-900"
                          >
                            {cand.product_name} ({Math.round(cand.score)}%)
                          </button>
                        ))}
                      </div>
                    )}

                    {/* Editable Fields */}
                    <div className="grid grid-cols-1 sm:grid-cols-12 gap-3">
                      <div className="sm:col-span-5">
                        <label className="block text-[11px] font-semibold text-slate-500 mb-1">
                          Catalogue Product
                        </label>
                        <select
                          value={line.matched_product_id || ''}
                          onChange={(e) => handleSelectProduct(line.id, e.target.value)}
                          className="w-full rounded-xl border border-slate-200 px-3 py-2 text-xs font-medium bg-white focus:border-emerald-700 outline-none"
                        >
                          <option value="">-- Select Catalogue Product --</option>
                          {products.map((p) => (
                            <option key={p.id} value={p.id}>
                              {p.name} ({p.brand})
                            </option>
                          ))}
                        </select>
                        {!line.matched_product_id && (
                          <input
                            type="text"
                            placeholder="Or type custom product name"
                            value={line.product_name_snapshot}
                            onChange={(e) =>
                              updateLine(line.id, {
                                product_name_snapshot: e.target.value,
                                was_manually_edited: true,
                                user_confirmed_line: true,
                              })
                            }
                            className="mt-1.5 w-full rounded-xl border border-slate-200 px-3 py-1.5 text-xs focus:border-emerald-700 outline-none"
                          />
                        )}
                      </div>

                      <div className="sm:col-span-3">
                        <label className="block text-[11px] font-semibold text-slate-500 mb-1">
                          Size / Variant
                        </label>
                        {line.available_variants && line.available_variants.length > 0 ? (
                          <select
                            value={line.matched_variant_id || ''}
                            onChange={(e) => handleSelectVariant(line.id, e.target.value)}
                            className={`w-full rounded-xl border px-3 py-2 text-xs font-medium bg-white outline-none ${
                              !line.matched_variant_id && line.available_variants.length > 1
                                ? 'border-amber-400 bg-amber-50/40'
                                : 'border-slate-200 focus:border-emerald-700'
                            }`}
                          >
                            <option value="">Select Size…</option>
                            {line.available_variants.map((v) => (
                              <option key={v.id} value={v.id}>
                                {v.size_label} — {formatCurrency(v.unit_price)}
                              </option>
                            ))}
                          </select>
                        ) : (
                          <input
                            type="text"
                            value={line.size_snapshot}
                            placeholder="e.g. 500g"
                            onChange={(e) =>
                              updateLine(line.id, { size_snapshot: e.target.value, was_manually_edited: true })
                            }
                            className="w-full rounded-xl border border-slate-200 px-3 py-2 text-xs focus:border-emerald-700 outline-none"
                          />
                        )}
                      </div>

                      <div className="sm:col-span-2">
                        <label className="block text-[11px] font-semibold text-slate-500 mb-1">Qty</label>
                        <input
                          type="number"
                          min="0.1"
                          step="any"
                          value={line.quantity}
                          onChange={(e) =>
                            updateLine(line.id, {
                              quantity: e.target.value === '' ? '' : Number(e.target.value),
                              was_manually_edited: true,
                              user_confirmed_line: true,
                            })
                          }
                          className={`w-full rounded-xl border px-3 py-2 text-xs font-semibold outline-none ${
                            !line.quantity || Number(line.quantity) <= 0
                              ? 'border-amber-400 bg-amber-50/50'
                              : 'border-slate-200 focus:border-emerald-700'
                          }`}
                        />
                      </div>

                      <div className="sm:col-span-2">
                        <label className="block text-[11px] font-semibold text-slate-500 mb-1">Unit Price</label>
                        <input
                          type="number"
                          min="0"
                          step="0.01"
                          disabled={!allowPriceOverride && Boolean(line.matched_variant_id)}
                          value={line.unit_price}
                          onChange={(e) =>
                            updateLine(line.id, {
                              unit_price: Number(e.target.value || 0),
                              was_manually_edited: true,
                            })
                          }
                          className="w-full rounded-xl border border-slate-200 px-2.5 py-2 text-xs font-mono disabled:bg-slate-50 disabled:text-slate-600 outline-none"
                        />
                        <div className="text-[11px] font-bold text-emerald-900 mt-1 text-right">
                          {formatCurrency(lineTotal)}
                        </div>
                      </div>
                    </div>
                  </div>
                )
              })}
            </div>
          </div>

          {/* Customer Metadata & Final Confirmation */}
          <div className="bg-white rounded-2xl border border-slate-200/90 p-5 shadow-card space-y-4">
            <h2 className="text-sm font-bold text-slate-900">Customer &amp; Order Totals</h2>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <div>
                <label className="block text-xs font-semibold text-slate-600 mb-1">Customer Name</label>
                <input
                  type="text"
                  value={customerName}
                  onChange={(e) => setCustomerName(e.target.value)}
                  placeholder="Optional customer name"
                  className="w-full rounded-xl border border-slate-200 px-3 py-2 text-xs focus:border-emerald-700 outline-none"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-600 mb-1">Phone</label>
                <input
                  type="tel"
                  value={customerPhone}
                  onChange={(e) => setCustomerPhone(e.target.value)}
                  placeholder="+91 98..."
                  className="w-full rounded-xl border border-slate-200 px-3 py-2 text-xs focus:border-emerald-700 outline-none"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-600 mb-1">Discount (₹)</label>
                <input
                  type="number"
                  min="0"
                  step="0.5"
                  value={discountAmount}
                  onChange={(e) => setDiscountAmount(Math.max(0, Number(e.target.value || 0)))}
                  className="w-full rounded-xl border border-slate-200 px-3 py-2 text-xs font-mono focus:border-emerald-700 outline-none"
                />
              </div>
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-600 mb-1">Shop Note</label>
              <input
                type="text"
                value={shopNote}
                onChange={(e) => setShopNote(e.target.value)}
                placeholder="Delivery instructions or counter note"
                className="w-full rounded-xl border border-slate-200 px-3 py-2 text-xs focus:border-emerald-700 outline-none"
              />
            </div>

            <div className="border-t border-slate-100 pt-4 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
              <div className="space-y-1">
                <div className="text-xs text-slate-500">
                  Subtotal: <span className="font-semibold text-slate-800">{formatCurrency(summary.subtotal)}</span>
                  {Number(discountAmount) > 0 && (
                    <span className="ml-2 text-emerald-700">
                      (-{formatCurrency(discountAmount)} discount)
                    </span>
                  )}
                </div>
                <div className="text-xl font-extrabold text-slate-900">
                  Final Total: <span className="text-emerald-900">{formatCurrency(summary.finalTotal)}</span>
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-2.5">
                <button
                  type="button"
                  disabled={submitting || lines.length === 0}
                  onClick={() => handleSaveOrder(false)}
                  className="inline-flex items-center gap-2 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 px-4 py-2.5 text-xs font-semibold text-slate-700 disabled:opacity-50"
                >
                  <Save className="h-4 w-4" />
                  Save for Review
                </button>
                <button
                  type="button"
                  disabled={submitting || !summary.allResolved}
                  onClick={() => handleSaveOrder(true)}
                  className="inline-flex items-center gap-2 rounded-xl bg-emerald-900 hover:bg-emerald-800 disabled:opacity-50 text-white px-5 py-2.5 text-xs font-bold shadow-sm transition-colors"
                >
                  {submitting ? <Loader2 className="h-4 w-4 animate-spin" /> : <ShieldCheck className="h-4 w-4 text-emerald-300" />}
                  {summary.allResolved ? 'Confirm & Save Order' : 'Resolve All Lines to Confirm'}
                </button>
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  )
}
