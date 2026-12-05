import { useState, useEffect, useMemo } from 'react'
import { useNavigate } from 'react-router-dom'
import { motion } from 'framer-motion'
import { Search, Plane, MapPin, Filter, ChevronRight, Globe, ChevronLeft, ChevronLeft as ChevronLeftIcon } from 'lucide-react'
import './WorldMap.css'

const REGION_GROUPS = [
  { label: '全部', regions: null },
  { label: '中国华北', regions: ['华北'] },
  { label: '中国华东', regions: ['华东'] },
  { label: '中国华南', regions: ['华南'] },
  { label: '中国西南', regions: ['西南'] },
  { label: '西北/东北', regions: ['西北', '东北'] },
  { label: '港澳台', regions: ['港澳台'] },
  { label: '东亚', regions: ['东亚'] },
  { label: '东南亚', regions: ['东南亚'] },
  { label: '南亚', regions: ['南亚'] },
  { label: '中东', regions: ['中东'] },
  { label: '西欧', regions: ['西欧'] },
  { label: '南欧', regions: ['南欧'] },
  { label: '东欧', regions: ['东欧', '布拉格'] },
  { label: '北美', regions: ['北美'] },
  { label: '南美', regions: ['南美'] },
  { label: '大洋洲', regions: ['大洋洲'] },
  { label: '非洲', regions: ['非洲'] }
]

const PAGE_SIZE = 20

function WorldMap({ darkMode }) {
  const navigate = useNavigate()
  const [airports, setAirports] = useState([])
  const [loading, setLoading] = useState(true)
  const [searchQuery, setSearchQuery] = useState('')
  const [selectedRegions, setSelectedRegions] = useState([])
  const [selectedCountry, setSelectedCountry] = useState('')
  const [selectedCity, setSelectedCity] = useState('')
  const [page, setPage] = useState(1)

  useEffect(() => {
    fetch('/api/airports')
      .then(r => r.json())
      .then(data => {
        if (data.success) {
          setAirports(data.airports || [])
        }
        setLoading(false)
      })
      .catch(() => setLoading(false))
  }, [])

  const countries = useMemo(() => {
    const set = new Set()
    airports.forEach(a => { if (a.country) set.add(a.country) })
    return Array.from(set).sort()
  }, [airports])

  const cities = useMemo(() => {
    const set = new Set()
    airports.forEach(a => {
      if (a.city) {
        const regionOk = selectedRegions.length === 0 || (a.region && selectedRegions.includes(a.region))
        const countryOk = !selectedCountry || a.country === selectedCountry
        if (regionOk && countryOk) set.add(a.city)
      }
    })
    return Array.from(set).sort()
  }, [airports, selectedRegions, selectedCountry])

  const filteredAirports = useMemo(() => {
    return airports.filter(a => {
      if (selectedRegions.length > 0 && (!a.region || !selectedRegions.includes(a.region))) return false
      if (selectedCountry && a.country !== selectedCountry) return false
      if (selectedCity && a.city !== selectedCity) return false
      if (searchQuery) {
        const q = searchQuery.toLowerCase()
        const haystack = [
          a.name?.toLowerCase(),
          a.code?.toLowerCase(),
          a.city?.toLowerCase(),
          a.country?.toLowerCase()
        ].join(' ')
        if (!haystack.includes(q)) return false
      }
      return true
    })
  }, [airports, searchQuery, selectedRegions, selectedCountry, selectedCity])

  const totalPages = Math.max(1, Math.ceil(filteredAirports.length / PAGE_SIZE))

  useEffect(() => {
    setPage(1)
  }, [searchQuery, JSON.stringify(selectedRegions), selectedCountry, selectedCity])

  useEffect(() => {
    window.scrollTo({ top: 0, behavior: 'smooth' })
  }, [page])

  const pagedAirports = useMemo(() => {
    const start = (page - 1) * PAGE_SIZE
    return filteredAirports.slice(start, start + PAGE_SIZE)
  }, [filteredAirports, page])

  const toggleRegion = (regions) => {
    if (!regions) {
      setSelectedRegions([])
      return
    }
    const isSelected = regions.every(r => selectedRegions.includes(r))
    if (isSelected) {
      setSelectedRegions(selectedRegions.filter(r => !regions.includes(r)))
    } else {
      setSelectedRegions([...new Set([...selectedRegions, ...regions])])
    }
  }

  const clearFilters = () => {
    setSearchQuery('')
    setSelectedRegions([])
    setSelectedCountry('')
    setSelectedCity('')
    setPage(1)
  }

  const hasFilters = searchQuery || selectedRegions.length > 0 || selectedCountry || selectedCity

  const renderPageNumbers = () => {
    const pages = []
    const maxVisible = 7
    let startPage = Math.max(1, page - 3)
    let endPage = Math.min(totalPages, startPage + maxVisible - 1)
    startPage = Math.max(1, endPage - maxVisible + 1)
    for (let i = startPage; i <= endPage; i++) pages.push(i)
    return pages
  }

  return (
    <div className={`airport-search-page ${darkMode ? 'dark' : 'light'}`}>
      <div className="search-header">
        <div className="container">
          <motion.h1 initial={{ opacity: 0, y: -20 }} animate={{ opacity: 1, y: 0 }}>
            <Globe size={36} />
            机场搜索
          </motion.h1>
          <motion.p initial={{ opacity: 0 }} animate={{ opacity: 1 }} transition={{ delay: 0.2 }}>
            浏览全球机场信息，查看摄影师在该机场的精彩作品
          </motion.p>
        </div>
      </div>

      <div className="search-controls">
        <div className="container">
          <div className="search-box">
            <Search size={18} />
            <input
              type="text"
              placeholder="搜索机场名称、四字代码、城市..."
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
            />
            {searchQuery && (
              <button className="clear-btn" onClick={() => setSearchQuery('')}>✕</button>
            )}
          </div>

          <div className="filter-section">
            <div className="filter-title">
              <Filter size={16} />
              <span>地区筛选</span>
              {hasFilters && (
                <button className="clear-filters" onClick={clearFilters}>清除筛选</button>
              )}
            </div>
            <div className="region-chips">
              {REGION_GROUPS.map(group => {
                const isActive = group.regions === null
                  ? selectedRegions.length === 0
                  : group.regions.every(r => selectedRegions.includes(r))
                return (
                  <button
                    key={group.label}
                    className={`region-chip ${isActive ? 'active' : ''}`}
                    onClick={() => toggleRegion(group.regions)}
                  >
                    {group.label}
                  </button>
                )
              })}
            </div>

            <div className="filter-row">
              <div className="select-group">
                <label><MapPin size={14} /> 国家</label>
                <select
                  value={selectedCountry}
                  onChange={(e) => { setSelectedCountry(e.target.value); setSelectedCity('') }}
                >
                  <option value="">全部国家</option>
                  {countries.map(c => <option key={c} value={c}>{c}</option>)}
                </select>
              </div>

              <div className="select-group">
                <label><Plane size={14} /> 城市</label>
                <select
                  value={selectedCity}
                  onChange={(e) => setSelectedCity(e.target.value)}
                >
                  <option value="">全部城市</option>
                  {cities.map(c => <option key={c} value={c}>{c}</option>)}
                </select>
              </div>

              <div className="result-count">
                共 <strong>{filteredAirports.length}</strong> 个机场 · 第 {page}/{totalPages} 页
              </div>
            </div>
          </div>
        </div>
      </div>

      <div className="airport-list-container">
        <div className="container">
          {loading ? (
            <div className="loading-state">
              <div className="loading-spinner"></div>
              <p>加载机场数据中...</p>
            </div>
          ) : filteredAirports.length === 0 ? (
            <div className="empty-state">
              <Plane size={48} />
              <p>没有找到符合条件的机场</p>
              <button className="clear-filters-btn" onClick={clearFilters}>清除筛选</button>
            </div>
          ) : (
            <>
              <motion.div
                className="airport-grid"
                initial="hidden"
                animate="visible"
                variants={{
                  hidden: { opacity: 0 },
                  visible: { opacity: 1, transition: { staggerChildren: 0.03 } }
                }}
              >
                {pagedAirports.map((airport) => (
                  <motion.div
                    key={airport.id}
                    className="airport-card"
                    onClick={() => navigate(`/airport/${airport.id}`)}
                    whileHover={{ y: -4, transition: { duration: 0.2 } }}
                    variants={{
                      hidden: { opacity: 0, y: 20 },
                      visible: { opacity: 1, y: 0 }
                    }}
                  >
                    <div className="airport-card-header">
                      <div className="airport-code">{airport.code}</div>
                      <div className="airport-photo-count">
                        <Plane size={14} />
                        <span>{airport.photo_count || 0}</span>
                      </div>
                    </div>
                    <div className="airport-name">{airport.name}</div>
                    <div className="airport-location">
                      {airport.city}{airport.city && airport.country ? ', ' : ''}{airport.country}
                      {airport.region ? ` · ${airport.region}` : ''}
                    </div>
                    <div className="airport-card-footer">
                      <span>查看详情</span>
                      <ChevronRight size={16} />
                    </div>
                  </motion.div>
                ))}
              </motion.div>

              {totalPages > 1 && (
                <div className="pagination">
                  <button
                    className="page-btn"
                    disabled={page === 1}
                    onClick={() => setPage(1)}
                    title="第一页"
                  >
                    «
                  </button>
                  <button
                    className="page-btn"
                    disabled={page === 1}
                    onClick={() => setPage(p => Math.max(1, p - 1))}
                  >
                    <ChevronLeftIcon size={14} />
                  </button>

                  {renderPageNumbers().map(p => (
                    <button
                      key={p}
                      className={`page-btn ${p === page ? 'active' : ''}`}
                      onClick={() => setPage(p)}
                    >
                      {p}
                    </button>
                  ))}

                  <button
                    className="page-btn"
                    disabled={page === totalPages}
                    onClick={() => setPage(p => Math.min(totalPages, p + 1))}
                  >
                    <ChevronRight size={14} />
                  </button>
                  <button
                    className="page-btn"
                    disabled={page === totalPages}
                    onClick={() => setPage(totalPages)}
                    title="最后一页"
                  >
                    »
                  </button>
                </div>
              )}
            </>
          )}
        </div>
      </div>
    </div>
  )
}

export default WorldMap
