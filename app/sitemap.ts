import type {MetadataRoute} from 'next';
export default function sitemap():MetadataRoute.Sitemap{const b='https://vigil-stellar-abdulsobs-projects.vercel.app';return ['','/privacy','/terms'].map(p=>({url:b+p,lastModified:new Date(),changeFrequency:'weekly',priority:p?0.5:1}))}
