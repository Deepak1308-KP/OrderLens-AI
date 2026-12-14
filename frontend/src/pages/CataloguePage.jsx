import React, { useCallback, useEffect, useState } from 'react'
import {
  Boxes,
  Edit3,
  Loader2,
  Package,
  Plus,
  Search,
  Trash2,
  X,
} from 'lucide-react'
import { api, formatCurrency, formatError } from '../lib/api'

const EMPTY_FORM = {
  name: '',
  category: 'Biscuits & Snacks',
  brand: '',
  sku: '',
  description: '',
  default_unit: 'pack',
  base_price: 0,
  stock_quantity: 100,
  aliases: '',
  variants: [{ size_label: '100g', packaging_type: 'pack', unit_price: 10, stock_quantity: 100, is_default: true }],
}

export default function CataloguePage() {
  const [products, setProducts] = useState([])
  const [categories, setCategories] = useState([])
  const [total, setTotal] = useState(0)
  const [search, setSearch] = useState('')
  const [category, setCategory] = useState('All')
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')

  const [selectedProduct, setSelectedProduct] = useState(null)
  const [modalOpen, setModalOpen] = useState(false)
  const [editingId, setEditingId] = useState(null)
  const [form, setForm] = useState(EMPTY_FORM)
  const [saving, setSaving] = useState(false)

  const fetchProducts = useCallback(async () => {
    setLoading(true)
    setError('')
    try {
      const params = new URLSearchParams({ page: '1', page_size: '100' })
      if (search.trim()) params.set('search', search.trim())
      if (category && category !== 'All') params.set('category', category)
      const { data } = await api.get(`/api/products?${params.toString()}`)
      setProducts(data.items || [])
      setCategories(data.categories || [])
      setTotal(data.total || 0)
    } catch (err) {
      setError(formatError(err, 'Failed to load product catalogue.'))
    } finally {
      setLoading(false)
    }
  }, [search, category])

  useEffect(() => {
    const timer = setTimeout(fetchProducts, 200)
    return () => clearTimeout(timer)
  }, [fetchProducts])

  const openCreateModal = () => {
    setEditingId(null)
    setForm(JSON.parse(JSON.stringify(EMPTY_FORM)))
    setModalOpen(true)
  }

  const openEditModal = (prod) => {
    setEditingId(prod.id)
    setForm({
      name: prod.name,
      category: prod.category,
      brand: prod.brand,
      sku: prod.sku,
      description: prod.description || '',
      default_unit: prod.default_unit || 'pack',
      base_price: Number(prod.base_price),
      stock_quantity: prod.stock_quantity,
      aliases: prod.aliases || '',
      variants:
        prod.variants && prod.variants.length > 0
          ? prod.variants.map((v) => ({
              id: v.id,
              size_label: v.size_label,
              packaging_type: v.packaging_type,
              sku: v.sku,
              unit_price: Number(v.unit_price),
              stock_quantity: v.stock_quantity,
              is_default: v.is_default,
            }))
          : [{ size_label: 'Standard', packaging_type: 'pack', unit_price: Number(prod.base_price), stock_quantity: prod.stock_quantity, is_default: true }],
    })
    setModalOpen(true)
  }

  const handleSave = async (e) => {
    e.preventDefault()
    setSaving(true)
    setError('')
    try {
      const payload = {
        ...form,
        base_price: Number(form.variants?.[0]?.unit_price ?? form.base_price),
        stock_quantity: form.variants.reduce((acc, v) => acc + Number(v.stock_quantity || 0), 0),
        variants: form.variants.map((v) => ({
          ...v,
          unit_price: Number(v.unit_price || 0),
          stock_quantity: Number(v.stock_quantity || 0),
        })),
      }
      if (editingId) {
        await api.put(`/api/products/${editingId}`, payload)
      } else {
        await api.post('/api/products', payload)
      }
      setModalOpen(false)
      fetchProducts()
    } catch (err) {
      setError(formatError(err, 'Failed to save product.'))
    } finally {
      setSaving(false)
    }
  }

  const handleDelete = async (prod) => {
    if (!window.confirm(`Remove "${prod.name}" from active catalogue?`)) return
    try {
      await api.delete(`/api/products/${prod.id}`)
      if (selectedProduct?.id === prod.id) setSelectedProduct(null)
      fetchProducts()
    } catch (err) {
      setError(formatError(err, 'Failed to delete product.'))
    }
  }

  const updateVariant = (idx, field, val) => {
    setForm((prev) => {
      const next = [...prev.variants]
      next[idx] = { ...next[idx], [field]: val }
      return { ...prev, variants: next }
    })
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-xl sm:text-2xl font-extrabold text-slate-900 tracking-tight">
            Product Catalogue
          </h1>
          <p className="text-sm text-slate-500 mt-0.5">
            {total} active retail products with size variants, aliases, pricing, and stock quantities.
          </p>
        </div>
        <button
          onClick={openCreateModal}
          className="inline-flex items-center gap-2 rounded-xl bg-emerald-900 hover:bg-emerald-800 text-white px-4 py-2.5 text-xs font-semibold shadow-sm self-start sm:self-auto"
        >
          <Plus className="h-4 w-4" />
          Add Product
        </button>
      </div>

      {/* Filters */}
      <div className="bg-white rounded-2xl border border-slate-200/90 p-4 shadow-card space-y-3">
        <div className="flex flex-col sm:flex-row gap-3">
          <div className="relative flex-1">
            <Search className="h-4 w-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search by product name, brand, SKU, or handwritten alias…"
              className="w-full rounded-xl border border-slate-200 pl-10 pr-4 py-2.5 text-sm focus:border-emerald-700 focus:ring-2 focus:ring-emerald-100 outline-none"
            />
          </div>
        </div>

        <div className="flex items-center gap-2 overflow-x-auto pb-1">
          {['All', ...categories].map((cat) => (
            <button
              key={cat}
              onClick={() => setCategory(cat)}
              className={`px-3 py-1.5 rounded-full text-xs font-semibold whitespace-nowrap border transition-colors ${
                category === cat
                  ? 'bg-emerald-900 text-white border-emerald-900'
                  : 'bg-slate-50 text-slate-600 border-slate-200 hover:bg-slate-100'
              }`}
            >
              {cat}
            </button>
          ))}
        </div>
      </div>

      {error && (
        <div className="rounded-xl bg-rose-50 border border-rose-200 p-3 text-xs text-rose-700">{error}</div>
      )}

      {/* Product Grid */}
      {loading ? (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
          {[...Array(6)].map((_, i) => (
            <div key={i} className="h-44 rounded-2xl bg-white border border-slate-200 animate-pulse" />
          ))}
        </div>
      ) : products.length === 0 ? (
        <div className="bg-white rounded-2xl border border-slate-200 p-12 text-center">
          <Boxes className="h-10 w-10 text-slate-300 mx-auto mb-3" />
          <h3 className="text-sm font-bold text-slate-900">No products match your filter</h3>
          <p className="text-xs text-slate-500 mt-1">Try clearing your search or add a new SKU to the catalogue.</p>
        </div>
      ) : (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
          {products.map((prod) => (
            <div
              key={prod.id}
              onClick={() => setSelectedProduct(prod)}
              className="bg-white rounded-2xl border border-slate-200/90 p-5 shadow-card hover:border-emerald-400 transition-all cursor-pointer flex flex-col justify-between gap-4"
            >
              <div>
                <div className="flex items-start justify-between gap-2">
                  <span className="text-[11px] font-semibold px-2.5 py-0.5 rounded-full bg-emerald-50 text-emerald-800 border border-emerald-200/80">
                    {prod.category}
                  </span>
                  <span className="font-mono text-[11px] text-slate-400">{prod.sku}</span>
                </div>
                <h3 className="text-sm font-bold text-slate-900 mt-2.5">{prod.name}</h3>
                <p className="text-xs text-slate-500 mt-0.5">{prod.brand}</p>

                <div className="flex flex-wrap gap-1.5 mt-3">
                  {(prod.variants || []).map((v) => (
                    <span
                      key={v.id}
                      className="text-[11px] font-medium px-2 py-0.5 rounded-lg bg-slate-100 text-slate-700"
                    >
                      {v.size_label} • {formatCurrency(v.unit_price)}
                    </span>
                  ))}
                </div>
              </div>

              <div className="pt-3 border-t border-slate-100 flex items-center justify-between">
                <div className="text-xs">
                  <span className="text-slate-500">Stock: </span>
                  <span className={`font-bold ${prod.stock_quantity < 50 ? 'text-amber-700' : 'text-slate-900'}`}>
                    {prod.stock_quantity}
                  </span>
                </div>

                <div className="flex items-center gap-1" onClick={(e) => e.stopPropagation()}>
                  <button
                    onClick={() => openEditModal(prod)}
                    className="p-1.5 rounded-lg text-slate-500 hover:text-emerald-800 hover:bg-emerald-50"
                    title="Edit product"
                  >
                    <Edit3 className="h-4 w-4" />
                  </button>
                  <button
                    onClick={() => handleDelete(prod)}
                    className="p-1.5 rounded-lg text-slate-500 hover:text-rose-600 hover:bg-rose-50"
                    title="Delete product"
                  >
                    <Trash2 className="h-4 w-4" />
                  </button>
                </div>
              </div>
            </div>
          ))}
        </div>
      )}

      {/* Product Detail Drawer */}
      {selectedProduct && (
        <div
          className="fixed inset-0 z-50 bg-slate-900/40 backdrop-blur-sm flex items-center justify-center p-4"
          onClick={() => setSelectedProduct(null)}
        >
          <div
            className="bg-white rounded-2xl max-w-lg w-full p-6 shadow-2xl space-y-4"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-start justify-between gap-3">
              <div>
                <span className="text-xs font-semibold text-emerald-800">{selectedProduct.category}</span>
                <h2 className="text-lg font-bold text-slate-900 mt-0.5">{selectedProduct.name}</h2>
                <p className="text-xs text-slate-500">
                  {selectedProduct.brand} • SKU {selectedProduct.sku}
                </p>
              </div>
              <button onClick={() => setSelectedProduct(null)} className="p-1 text-slate-400 hover:text-slate-700">
                <X className="h-5 w-5" />
              </button>
            </div>
            {selectedProduct.description && (
              <p className="text-xs text-slate-600 leading-relaxed">{selectedProduct.description}</p>
            )}
            {selectedProduct.aliases && (
              <div className="text-xs text-slate-500">
                <span className="font-semibold text-slate-700">Matching Aliases: </span>
                {selectedProduct.aliases}
              </div>
            )}
            <div className="border border-slate-200 rounded-xl overflow-hidden">
              <table className="w-full text-left text-xs">
                <thead className="bg-slate-50 border-b border-slate-200 text-slate-500">
                  <tr>
                    <th className="py-2 px-3">Size</th>
                    <th className="py-2 px-3">SKU</th>
                    <th className="py-2 px-3">Price</th>
                    <th className="py-2 px-3">Stock</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {(selectedProduct.variants || []).map((v) => (
                    <tr key={v.id}>
                      <td className="py-2 px-3 font-semibold text-slate-800">
                        {v.size_label} ({v.packaging_type})
                      </td>
                      <td className="py-2 px-3 font-mono text-slate-500">{v.sku}</td>
                      <td className="py-2 px-3 font-semibold text-emerald-900">{formatCurrency(v.unit_price)}</td>
                      <td className="py-2 px-3">{v.stock_quantity}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {/* Add / Edit Product Modal */}
      {modalOpen && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 backdrop-blur-sm flex items-center justify-center p-4 overflow-y-auto">
          <div className="bg-white rounded-2xl max-w-2xl w-full p-6 shadow-2xl my-8">
            <div className="flex items-center justify-between pb-4 border-b border-slate-100">
              <h2 className="text-base font-bold text-slate-900 flex items-center gap-2">
                <Package className="h-4 w-4 text-emerald-800" />
                {editingId ? 'Edit Catalogue Product' : 'Add New Product'}
              </h2>
              <button onClick={() => setModalOpen(false)} className="p-1 text-slate-400 hover:text-slate-600">
                <X className="h-5 w-5" />
              </button>
            </div>

            <form onSubmit={handleSave} className="mt-4 space-y-4">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">Product Name</label>
                  <input
                    required
                    value={form.name}
                    onChange={(e) => setForm({ ...form, name: e.target.value })}
                    className="w-full rounded-xl border border-slate-200 px-3 py-2 text-xs outline-none focus:border-emerald-700"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">Brand</label>
                  <input
                    required
                    value={form.brand}
                    onChange={(e) => setForm({ ...form, brand: e.target.value })}
                    className="w-full rounded-xl border border-slate-200 px-3 py-2 text-xs outline-none focus:border-emerald-700"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">Category</label>
                  <input
                    required
                    value={form.category}
                    onChange={(e) => setForm({ ...form, category: e.target.value })}
                    className="w-full rounded-xl border border-slate-200 px-3 py-2 text-xs outline-none focus:border-emerald-700"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">Base SKU</label>
                  <input
                    required
                    value={form.sku}
                    onChange={(e) => setForm({ ...form, sku: e.target.value })}
                    className="w-full rounded-xl border border-slate-200 px-3 py-2 text-xs font-mono outline-none focus:border-emerald-700"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Handwriting Aliases / Abbreviations (comma-separated)
                </label>
                <input
                  value={form.aliases}
                  onChange={(e) => setForm({ ...form, aliases: e.target.value })}
                  placeholder="e.g. parle g, parleg, glucose biscuit"
                  className="w-full rounded-xl border border-slate-200 px-3 py-2 text-xs outline-none focus:border-emerald-700"
                />
              </div>

              <div className="space-y-2">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-bold text-slate-800">Size Variants &amp; Pricing</span>
                  <button
                    type="button"
                    onClick={() =>
                      setForm((prev) => ({
                        ...prev,
                        variants: [
                          ...prev.variants,
                          { size_label: '', packaging_type: 'pack', unit_price: 0, stock_quantity: 50, is_default: false },
                        ],
                      }))
                    }
                    className="text-xs font-semibold text-emerald-800 hover:underline"
                  >
                    + Add Size Variant
                  </button>
                </div>

                {form.variants.map((v, idx) => (
                  <div key={idx} className="grid grid-cols-12 gap-2 items-center">
                    <input
                      required
                      placeholder="Size (e.g. 500g)"
                      value={v.size_label}
                      onChange={(e) => updateVariant(idx, 'size_label', e.target.value)}
                      className="col-span-3 rounded-lg border border-slate-200 px-2.5 py-1.5 text-xs"
                    />
                    <input
                      required
                      placeholder="Unit (pack)"
                      value={v.packaging_type}
                      onChange={(e) => updateVariant(idx, 'packaging_type', e.target.value)}
                      className="col-span-3 rounded-lg border border-slate-200 px-2.5 py-1.5 text-xs"
                    />
                    <input
                      required
                      type="number"
                      min="0"
                      step="0.01"
                      placeholder="Price ₹"
                      value={v.unit_price}
                      onChange={(e) => updateVariant(idx, 'unit_price', e.target.value)}
                      className="col-span-2 rounded-lg border border-slate-200 px-2.5 py-1.5 text-xs"
                    />
                    <input
                      required
                      type="number"
                      min="0"
                      placeholder="Stock"
                      value={v.stock_quantity}
                      onChange={(e) => updateVariant(idx, 'stock_quantity', e.target.value)}
                      className="col-span-3 rounded-lg border border-slate-200 px-2.5 py-1.5 text-xs"
                    />
                    <button
                      type="button"
                      disabled={form.variants.length <= 1}
                      onClick={() =>
                        setForm((prev) => ({
                          ...prev,
                          variants: prev.variants.filter((_, i) => i !== idx),
                        }))
                      }
                      className="col-span-1 text-slate-400 hover:text-rose-600 disabled:opacity-30 flex justify-center"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </div>
                ))}
              </div>

              <div className="flex justify-end gap-2 pt-3 border-t border-slate-100">
                <button
                  type="button"
                  onClick={() => setModalOpen(false)}
                  className="rounded-xl border border-slate-200 px-4 py-2 text-xs font-semibold text-slate-700"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={saving}
                  className="rounded-xl bg-emerald-900 hover:bg-emerald-800 text-white px-5 py-2 text-xs font-semibold flex items-center gap-2 disabled:opacity-60"
                >
                  {saving && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
                  {editingId ? 'Save Changes' : 'Create Product'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  )
}
