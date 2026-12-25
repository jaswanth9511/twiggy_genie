import React, { useEffect, useMemo, useState } from 'react';
import {
  Cookie,
  Fish,
  Flame,
  Salad,
  Soup,
  Sparkles,
  Sun,
  Utensils,
} from 'lucide-react';
import { getDishFallbackMeta } from '../lib/foodImages';

interface SafeFoodImageProps {
  src: string;
  alt: string;
  className?: string;
  loading?: 'lazy' | 'eager';
  fetchPriority?: 'high' | 'low' | 'auto';
  decoding?: 'async' | 'sync' | 'auto';
  width?: number;
  height?: number;
  resizeWidth?: number;
  cuisine?: string;
  restaurantId?: string;
  retryKey?: number;
}

function optimizeExternalImageUrl(rawUrl: string, resizeWidth?: number): string {
  if (!rawUrl || !resizeWidth || rawUrl.startsWith('/') || rawUrl.startsWith('data:')) {
    return rawUrl;
  }
  if (!/^https:\/\//i.test(rawUrl)) return rawUrl;
  try {
    const parsed = new URL(rawUrl);
    if (parsed.hostname === 'images.unsplash.com') {
      if (!parsed.searchParams.has('w')) parsed.searchParams.set('w', String(resizeWidth));
      if (!parsed.searchParams.has('q')) parsed.searchParams.set('q', '75');
      if (!parsed.searchParams.has('auto')) parsed.searchParams.set('auto', 'format');
      return parsed.toString();
    }
    if (parsed.hostname === 'images.pexels.com') {
      if (!parsed.searchParams.has('w')) parsed.searchParams.set('w', String(resizeWidth));
      if (!parsed.searchParams.has('auto')) parsed.searchParams.set('auto', 'compress');
      return parsed.toString();
    }
    if (parsed.hostname === 'res.cloudinary.com' && parsed.pathname.includes('/upload/')) {
      if (!/\/upload\/[^/]*w_\d+/.test(parsed.pathname)) {
        parsed.pathname = parsed.pathname.replace(
          '/upload/',
          `/upload/f_auto,q_auto,w_${resizeWidth}/`
        );
      }
      return parsed.toString();
    }
    return rawUrl;
  } catch {
    return rawUrl;
  }
}

function CategoryIcon({ category, color }: { category: string; color: string }) {
  const cls = 'w-6 h-6 opacity-90';
  const style = { color };
  switch (category) {
    case 'biryani':
      return <Flame className={cls} style={style} />;
    case 'dosa':
      return <Sun className={cls} style={style} />;
    case 'chinese':
      return <Soup className={cls} style={style} />;
    case 'chaat':
      return <Sparkles className={cls} style={style} />;
    case 'seafood':
      return <Fish className={cls} style={style} />;
    case 'dessert':
      return <Cookie className={cls} style={style} />;
    case 'healthy':
      return <Salad className={cls} style={style} />;
    default:
      return <Utensils className={cls} style={style} />;
  }
}

export const SafeFoodImage: React.FC<SafeFoodImageProps> = ({
  src,
  alt,
  className = '',
  loading = 'lazy',
  fetchPriority,
  decoding = 'async',
  width,
  height,
  resizeWidth,
  cuisine = '',
  restaurantId = '',
  retryKey = 0,
}) => {
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    setFailed(false);
  }, [src, retryKey]);

  const fallbackMeta = useMemo(
    () => getDishFallbackMeta(alt, cuisine, restaurantId),
    [alt, cuisine, restaurantId]
  );

  if (failed || !src) {
    const shortTitle = alt.length > 26 ? `${alt.slice(0, 24).trim()}…` : alt;
    return (
      <div
        className={`flex flex-col items-center justify-center p-2.5 text-center select-none ${className}`}
        style={{
          background: `linear-gradient(135deg, ${fallbackMeta.bgFrom} 0%, ${fallbackMeta.bgTo} 100%)`,
        }}
        role="img"
        aria-label={alt}
        data-fallback-card="true"
      >
        <div
          className="w-10 h-10 rounded-xl flex items-center justify-center bg-white/80 shadow-xs mb-1.5"
          style={{ border: `1px solid ${fallbackMeta.accent}33` }}
        >
          <CategoryIcon category={fallbackMeta.category} color={fallbackMeta.accent} />
        </div>
        <span
          className="text-[10px] font-bold uppercase tracking-wider leading-none mb-0.5"
          style={{ color: fallbackMeta.accent }}
        >
          {fallbackMeta.label}
        </span>
        <span className="text-[11px] font-semibold text-slate-800 leading-tight line-clamp-1 max-w-[92%]">
          {shortTitle}
        </span>
      </div>
    );
  }

  const optimized = optimizeExternalImageUrl(src, resizeWidth);
  const effectiveSrc =
    retryKey > 0 ? `${optimized}${optimized.includes('?') ? '&' : '?'}r=${retryKey}` : optimized;

  return (
    <img
      src={effectiveSrc}
      alt={alt}
      loading={loading}
      decoding={decoding}
      fetchPriority={fetchPriority}
      width={width}
      height={height}
      className={className}
      onError={() => setFailed(true)}
    />
  );
};
