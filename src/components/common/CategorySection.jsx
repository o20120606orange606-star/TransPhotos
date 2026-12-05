import { useState, useEffect } from 'react'
import { Link } from 'react-router-dom'
import { motion } from 'framer-motion'
import { Plane, Heart, Star, Shield, Moon, Sun, Car, Train, Ship, Bike, Truck, Tag, Bus } from 'lucide-react'
import './CategorySection.css'

const iconMap = {
  plane: Plane, car: Car, train: Train, ship: Ship, bike: Bike, truck: Truck,
  sun: Sun, moon: Moon, tag: Tag, bus: Bus, heart: Heart, star: Star, shield: Shield
}

const fallbackCategories = [
  { id: 1, name: '汽车', icon: 'car', color: '#f97316', photo_count: 0 },
  { id: 2, name: '火车/地铁', icon: 'train', color: '#eab308', photo_count: 0 },
  { id: 3, name: '飞机', icon: 'plane', color: '#3b82f6', photo_count: 0 },
  { id: 4, name: '船舶', icon: 'ship', color: '#0ea5e9', photo_count: 0 },
  { id: 5, name: '摩托车', icon: 'bike', color: '#ef4444', photo_count: 0 },
  { id: 6, name: '特种车辆', icon: 'truck', color: '#8b5cf6', photo_count: 0 },
  { id: 7, name: '夜景', icon: 'moon', color: '#6366f1', photo_count: 0 },
  { id: 8, name: '风光', icon: 'sun', color: '#f59e0b', photo_count: 0 },
  { id: 9, name: '其他', icon: 'tag', color: '#64748b', photo_count: 0 }
]

const defaultColors = ['#f97316', '#eab308', '#3b82f6', '#0ea5e9', '#ef4444', '#8b5cf6', '#6366f1', '#f59e0b', '#64748b']

function CategorySection({ darkMode }) {
  const [categories, setCategories] = useState([])
  const [loading, setLoading] = useState(true)

  useEffect(() => {
    fetch('/api/categories')
      .then(r => r.json())
      .then(data => {
        if (data.success && data.categories && data.categories.length > 0) {
          setCategories(data.categories)
        } else {
          setCategories(fallbackCategories)
        }
      })
      .catch(() => setCategories(fallbackCategories))
      .finally(() => setLoading(false))
  }, [])

  const getIcon = (iconName) => {
    const IconComp = iconMap[iconName] || Tag
    return <IconComp size={24} />
  }

  if (loading) {
    return (
      <section className="categories">
        <div className="container">
          <div className="categories-grid">
            {Array.from({ length: 6 }).map((_, i) => (
              <div key={i} className="category-card loading">
                <div className="skeleton-line long"></div>
                <div className="skeleton-line short"></div>
              </div>
            ))}
          </div>
        </div>
      </section>
    )
  }

  return (
    <section className="categories">
      <div className="container">
        <motion.div 
          className="categories-header"
          initial={{ opacity: 0, y: 20 }}
          whileInView={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.5 }}
        >
          <h2>探索分类</h2>
          <p>发现不同类型的交通工具摄影作品</p>
        </motion.div>

        <div className="categories-grid">
          {categories.map((category, index) => {
            const color = category.color || defaultColors[index % defaultColors.length]
            return (
              <motion.div
                key={category.id}
                initial={{ opacity: 0, scale: 0.9 }}
                whileInView={{ opacity: 1, scale: 1 }}
                transition={{ delay: index * 0.05 }}
              >
                <Link 
                  to={`/gallery?category=${category.id}`}
                  className={`category-card ${darkMode ? 'dark' : 'light'}`}
                  style={{ '--category-color': color }}
                >
                  <div className="category-icon">
                    {getIcon(category.icon)}
                  </div>
                  <div className="category-info">
                    <h3>{category.name}</h3>
                    <p>{(category.photo_count || 0).toLocaleString()} 张照片</p>
                  </div>
                  <div className="category-arrow">
                    <svg width="20" height="20" viewBox="0 0 20 20" fill="none">
                      <path d="M7 4L14 10L7 16" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"/>
                    </svg>
                  </div>
                </Link>
              </motion.div>
            )
          })}
        </div>
      </div>
    </section>
  )
}

export default CategorySection
