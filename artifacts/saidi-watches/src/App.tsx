import { type FormEvent, type ReactNode, useEffect, useMemo, useRef, useState } from 'react';
import { QueryClient, QueryClientProvider, useQueryClient } from '@tanstack/react-query';
import { ClerkProvider, SignIn, SignUp, useClerk } from '@clerk/react';
import { publishableKeyFromHost } from '@clerk/react/internal';
import { shadcn } from '@clerk/themes';
import { ErrorBoundary } from '@/components/error-boundary';
import { Toaster } from '@/components/ui/toaster';
import { TooltipProvider } from '@/components/ui/tooltip';
import {
  useArchiveWatch, useCreateWatch, useCreateWatchSubmission, useGetAdminDashboard,
  useGetAdminWatchSubmission, useGetAdminWatchSubmissions, useGetBusinessSettings,
  useGetWatch, useGetWatchHighlights, useGetWatches, useUpdateAdminWatchSubmission,
  useUpdateBusinessSettings, useUpdateWatch, getGetWatchesQueryKey,
  getGetWatchHighlightsQueryKey, getGetWatchQueryKey, getGetAdminDashboardQueryKey,
  getGetAdminWatchSubmissionsQueryKey, getGetAdminWatchSubmissionQueryKey,
  getGetBusinessSettingsQueryKey,
} from '@workspace/api-client-react';
import type { Watch, WatchSubmission, WatchInput, BusinessSettingsUpdate } from '@workspace/api-client-react';
import { WatchAvailability, WatchCondition, SubmissionStatus } from '@workspace/api-client-react';
import {
  ArrowLeft, ArrowRight, ArrowUpRight, Check,
  Instagram, MapPin, Menu, Search, Shield, SlidersHorizontal, Watch as WatchIcon,
  X, Plus, Pencil, Archive, MessageCircle, LayoutDashboard, ClipboardList, Settings,
  LogOut, ExternalLink, Save, CircleAlert, ImageOff, CheckCircle2,
} from 'lucide-react';
import { Link, Route, Switch, Router as WouterRouter, useLocation } from 'wouter';

const client = new QueryClient();
type Lang = 'ar' | 'en';
const basePath = import.meta.env.BASE_URL.replace(/\/$/, '');
const clerkPubKey = publishableKeyFromHost(
  window.location.hostname,
  import.meta.env.VITE_CLERK_PUBLISHABLE_KEY,
);
const clerkProxyUrl = import.meta.env.VITE_CLERK_PROXY_URL;
if (!clerkPubKey) {
  throw new Error('Missing Clerk publishable key.');
}
const t = {
  ar: {
    shop: 'صعيدي للساعات', navWatches: 'الساعات', navSell: 'بيع ساعتك', navAbout: 'عن المتجر',
    location: 'وسط البلد، عمّان', heroEyebrow: 'أول ويبسايت أردني مختص بالساعات الثمينة المستعملة',
    heroTitle: 'الوقت يستحق\nاختيارًا يليق به.', heroSub: 'نشتري ونبيع الساعات الأصلية بعناية. اكتشف القطع المتاحة، أو أخبرنا عن ساعتك.',
    browse: 'تصفّح الساعات', sell: 'اعرض ساعتك للبيع', current: 'المعروض حاليًا',
    currentSub: 'قطع متاحة الآن من سايدي للساعات', all: 'كل الساعات', view: 'اكتشف القطع',
    emptyTitle: 'قريبًا، ستجد ساعتك هنا', emptyText: 'نعمل على تحديث المعروض. تواصل معنا أو أخبرنا عن الساعة التي تبحث عنها.',
    inquire: 'استفسر عبر واتساب', trustTitle: 'اختيار واعٍ، وتواصل مباشر',
    trust1: 'ساعات مختارة بعناية', trust1sub: 'تفاصيل واضحة لكل قطعة معروضة.',
    trust2: 'بيع وشراء ببساطة', trust2sub: 'ابدأ محادثة مباشرة مع فريقنا.',
    trust3: 'من قلب عمّان', trust3sub: 'وسط البلد، عمّان — نرحّب بتواصلك.',
    sellTitle: 'ساعة ما عادت تلبسها؟', sellSub: 'خلّينا نعرف عنها. بنراجع التفاصيل وبنرجعلك على واتساب.',
    sellCta: 'اعرض ساعتك علينا', footerText: 'ساعات مختارة. وتواصل على قدّ الثقة.',
    search: 'ابحث عن ماركة أو موديل', brand: 'الماركة', allBrands: 'كل الماركات',
    condition: 'الحالة', allConditions: 'كل الحالات', availability: 'التوفر',
    sort: 'ترتيب حسب', newest: 'الأحدث', lowHigh: 'السعر: الأقل أولًا', highLow: 'السعر: الأعلى أولًا',
    results: 'نتيجة', noResults: 'ما لقينا ساعات بهالمواصفات', clear: 'امسح الفلاتر',
    back: 'العودة للمعروض', reference: 'الرقم المرجعي', status: 'الحالة', price: 'السعر',
    details: 'تفاصيل الساعة', contact: 'اسأل عن هذه الساعة', noImage: 'لا توجد صورة حاليًا',
    sellFormTitle: 'احكيلنا عن ساعتك', sellFormSub: 'ما بتحتاج حساب، والصور مش مطلوبة لإرسال طلبك.',
    contactInfo: 'معلومات التواصل', watchInfo: 'معلومات الساعة', yourName: 'الاسم الكامل',
    whatsapp: 'رقم واتساب', brandLabel: 'الماركة', model: 'الموديل (اختياري)',
    conditionLabel: 'حالة الساعة', working: 'الساعة شغّالة', box: 'معها العلبة والأوراق',
    expectedPrice: 'السعر المتوقع (JOD، اختياري)', description: 'تفاصيل إضافية',
    descriptionPlaceholder: 'احكيلنا عن حالة الساعة وأي تفاصيل مهمة...', consent: 'أوافق على التواصل معي بخصوص هذا الطلب.',
    send: 'إرسال الطلب', sending: 'جارٍ الإرسال...', photoUnavailable: 'رفع الصور غير متاح مؤقتًا',
    photoExplain: 'التخزين الدائم للصور غير مفعّل حاليًا. تقدر ترسل طلبك بدون صور، ونرجعلك إذا احتجنا تفاصيل إضافية.',
    successTitle: 'وصلنا طلبك، يسعدنا تواصلك', successText: 'احتفظ بالرقم المرجعي لمتابعة طلبك.',
    successReference: 'رقم الطلب', privacy: 'الخصوصية', privacyTitle: 'خصوصيتك تهمّنا',
    privacyBody: 'نستخدم الاسم ورقم واتساب وتفاصيل الساعة التي ترسلها فقط لمراجعة طلبك والتواصل معك بخصوصه. لا نطلب إنشاء حساب لإرسال الاستفسار. لا ترفق معلومات شخصية غير ضرورية. يمكنك التواصل معنا لطلب تحديث بياناتك أو حذفها.',
    contactPrivacy: 'للاستفسارات حول بياناتك، تواصل معنا عبر واتساب أو إنستغرام.',
    loading: 'لحظة، بنحمّل المعلومات...', retry: 'حاول مرة ثانية', error: 'تعذّر تحميل المعلومات',
    admin: 'إدارة المتجر', signIn: 'تسجيل دخول الإدارة', adminNotice: 'هذه الصفحة مخصصة لفريق سايدي.',
    signOut: 'تسجيل الخروج',
    dashboard: 'نظرة عامة', inventory: 'الساعات', submissions: 'طلبات البيع', settings: 'إعدادات المتجر',
    addWatch: 'إضافة ساعة', editWatch: 'تعديل الساعة', archiveWatch: 'أرشفة',
    noWatches: 'ما في ساعات مضافة لحد الآن', addFirst: 'أضف أول ساعة نصيًا. الصور ستظهر كحالة فارغة لحين تفعيل التخزين.',
    noSubmissions: 'ما في طلبات بيع حاليًا', created: 'تاريخ الإرسال', customer: 'العميل',
    adminDetail: 'تفاصيل الطلب', internalNotes: 'ملاحظات داخلية', offer: 'عرض الشراء (JOD)',
    updateSubmission: 'حفظ تحديث الطلب', saveSettings: 'حفظ الإعدادات', saved: 'تم الحفظ بنجاح',
    businessName: 'اسم المتجر بالإنجليزية', arabicName: 'اسم المتجر بالعربية', instagramUrl: 'رابط إنستغرام',
    waNumber: 'رقم واتساب المتجر', locationAr: 'الموقع بالعربية', locationEn: 'الموقع بالإنجليزية',
    headlineAr: 'العنوان الرئيسي بالعربية', subtitleAr: 'الوصف بالعربية', supportTextAr: 'نص الدعم بالعربية',
    imagePaths: 'مسارات الصور (غير متاحة)', featured: 'إبراز في الصفحة الرئيسية',
    availabilityLabel: 'التوفر', conditionWatch: 'الحالة', descriptionWatch: 'وصف الساعة',
    originalPrice: 'السعر السابق (JOD، اختياري)', referenceNumber: 'الرقم المرجعي (اختياري)',
    brandRequired: 'اكتب الماركة', priceRequired: 'أدخل سعرًا صحيحًا', descriptionRequired: 'أضف وصفًا',
    savedWatch: 'تم حفظ الساعة', archiveConfirm: 'هل تريد أرشفة هذه الساعة؟', yes: 'أرشفة الساعة',
    cancel: 'إلغاء', noPhotoNote: 'رفع الصور غير متاح حاليًا. ستظهر الساعة بحالة صورة فارغة.',
    allStatuses: 'كل الحالات', statusNew: 'جديد', statusReview: 'قيد المراجعة',
    statusOffer: 'تم إرسال عرض', statusAccepted: 'مقبول', statusRejected: 'مرفوض', statusClosed: 'مغلق',
    workingYes: 'تعمل', workingNo: 'لا تعمل', boxYes: 'العلبة والأوراق متوفرة', boxNo: 'بدون علبة وأوراق',
  },
  en: {
    shop: 'SAIDI WATCHES', navWatches: 'Watches', navSell: 'Sell your watch', navAbout: 'About',
    location: 'Downtown Amman', heroEyebrow: 'A considered watch destination in Amman',
    heroTitle: 'Time deserves\na better choice.', heroSub: 'We buy and sell authentic watches with care. Explore what is available, or tell us about your watch.',
    browse: 'Explore watches', sell: 'Offer your watch', current: 'IN THE COLLECTION',
    currentSub: 'Available pieces at Saidi Watches', all: 'All watches', view: 'Explore the collection',
    emptyTitle: 'Your next watch will be here', emptyText: 'We are refreshing the collection. Get in touch or tell us what you are looking for.',
    inquire: 'Ask us on WhatsApp', trustTitle: 'A considered choice. A direct conversation.',
    trust1: 'Selected with care', trust1sub: 'Clear details for every listed piece.',
    trust2: 'Buying & selling, simply', trust2sub: 'Start a direct conversation with our team.',
    trust3: 'From the heart of Amman', trust3sub: 'Downtown Amman — we would love to hear from you.',
    sellTitle: 'A watch you no longer wear?', sellSub: 'Tell us about it. We will review the details and get back to you on WhatsApp.',
    sellCta: 'Offer your watch', footerText: 'Considered watches. Conversations built on trust.',
    search: 'Search brand or model', brand: 'Brand', allBrands: 'All brands',
    condition: 'Condition', allConditions: 'All conditions', availability: 'Availability',
    sort: 'Sort by', newest: 'Newest', lowHigh: 'Price: low to high', highLow: 'Price: high to low',
    results: 'results', noResults: 'No watches match these filters', clear: 'Clear filters',
    back: 'Back to collection', reference: 'Reference', status: 'Availability', price: 'Price',
    details: 'Watch details', contact: 'Ask about this watch', noImage: 'No image available',
    sellFormTitle: 'Tell us about your watch', sellFormSub: 'No account needed. Photos are not required to send your inquiry.',
    contactInfo: 'Your contact details', watchInfo: 'Watch details', yourName: 'Full name',
    whatsapp: 'WhatsApp number', brandLabel: 'Brand', model: 'Model (optional)',
    conditionLabel: 'Condition', working: 'The watch is working', box: 'Box and papers included',
    expectedPrice: 'Expected price (JOD, optional)', description: 'Anything else to share',
    descriptionPlaceholder: 'Tell us about its condition and any details that may help...', consent: 'I agree to be contacted about this inquiry.',
    send: 'Send inquiry', sending: 'Sending...', photoUnavailable: 'Photo uploads temporarily unavailable',
    photoExplain: 'Persistent photo storage is not enabled yet. Send your inquiry without photos and we will follow up if we need more details.',
    successTitle: 'Your inquiry is with us', successText: 'Keep this reference number for your records.',
    successReference: 'Inquiry reference', privacy: 'Privacy', privacyTitle: 'Your privacy matters',
    privacyBody: 'We use the name, WhatsApp number and watch details you provide only to review your inquiry and contact you about it. No account is needed to submit an inquiry. Please do not include unnecessary personal information. Contact us to request an update or deletion.',
    contactPrivacy: 'For questions about your information, contact us on WhatsApp or Instagram.',
    loading: 'Loading details...', retry: 'Try again', error: 'We could not load this information',
    admin: 'Store administration', signIn: 'Admin sign in', adminNotice: 'This area is for the Saidi team.',
    signOut: 'Sign out',
    dashboard: 'Overview', inventory: 'Watches', submissions: 'Sell inquiries', settings: 'Store settings',
    addWatch: 'Add a watch', editWatch: 'Edit watch', archiveWatch: 'Archive',
    noWatches: 'No watches added yet', addFirst: 'Add the first text-only watch. A real empty image state will show until storage is enabled.',
    noSubmissions: 'No sell inquiries yet', created: 'Submitted', customer: 'Customer',
    adminDetail: 'Inquiry details', internalNotes: 'Internal notes', offer: 'Purchase offer (JOD)',
    updateSubmission: 'Save inquiry update', saveSettings: 'Save settings', saved: 'Saved successfully',
    businessName: 'Business name', arabicName: 'Business name in Arabic', instagramUrl: 'Instagram URL',
    waNumber: 'Store WhatsApp number', locationAr: 'Location in Arabic', locationEn: 'Location in English',
    headlineAr: 'Arabic headline', subtitleAr: 'Arabic subtitle', supportTextAr: 'Arabic support text',
    imagePaths: 'Image paths (unavailable)', featured: 'Feature on homepage',
    availabilityLabel: 'Availability', conditionWatch: 'Condition', descriptionWatch: 'Watch description',
    originalPrice: 'Original price (JOD, optional)', referenceNumber: 'Reference number (optional)',
    brandRequired: 'Enter a brand', priceRequired: 'Enter a valid price', descriptionRequired: 'Add a description',
    savedWatch: 'Watch saved', archiveConfirm: 'Archive this watch?', yes: 'Archive watch',
    cancel: 'Cancel', noPhotoNote: 'Photo uploads are unavailable. This watch will display a genuine empty image state.',
    allStatuses: 'All statuses', statusNew: 'New', statusReview: 'Reviewing',
    statusOffer: 'Offer sent', statusAccepted: 'Accepted', statusRejected: 'Rejected', statusClosed: 'Closed',
    workingYes: 'Working', workingNo: 'Not working', boxYes: 'Box and papers included', boxNo: 'No box or papers',
  },
};
const money = (value: number, lang: Lang) => new Intl.NumberFormat(lang === 'ar' ? 'ar-JO-u-nu-latn' : 'en-JO-u-nu-latn', { numberingSystem: 'latn', maximumFractionDigits: 0 }).format(value);
const date = (value: string, lang: Lang) => new Intl.DateTimeFormat(lang === 'ar' ? 'ar-JO-u-nu-latn' : 'en-GB-u-nu-latn', { numberingSystem: 'latn', day: 'numeric', month: 'short', year: 'numeric' }).format(new Date(value));
const statusName = (s: string, lang: Lang) => {
  const m: Record<string, keyof typeof t.ar> = { New: 'statusNew', Reviewing: 'statusReview', 'Offer Sent': 'statusOffer', Accepted: 'statusAccepted', Rejected: 'statusRejected', Closed: 'statusClosed' };
  return t[lang][m[s] || 'statusNew'];
};
const conditionName = (condition: string, lang: Lang) => {
  const m: Record<string, string> = { New: lang === 'ar' ? 'جديدة' : 'New', 'Like New': lang === 'ar' ? 'كالجديدة' : 'Like New', Good: lang === 'ar' ? 'جيدة' : 'Good', Fair: lang === 'ar' ? 'مقبولة' : 'Fair', 'Needs Repair': lang === 'ar' ? 'تحتاج تصليح' : 'Needs Repair' };
  return m[condition] || condition;
};
const availabilityName = (availability: string, lang: Lang) => {
  const m: Record<string, string> = { Available: lang === 'ar' ? 'متاحة' : 'Available', Reserved: lang === 'ar' ? 'محجوزة' : 'Reserved', Sold: lang === 'ar' ? 'مباعة' : 'Sold' };
  return m[availability] || availability;
};
function useLanguage() {
  const [lang, setLang] = useState<Lang>(() => localStorage.getItem('saidi-language') === 'en' ? 'en' : 'ar');
  useEffect(() => {
    document.documentElement.lang = lang;
    document.documentElement.dir = lang === 'ar' ? 'rtl' : 'ltr';
    localStorage.setItem('saidi-language', lang);
  }, [lang]);
  return { lang, setLang, copy: t[lang] };
}
function usePageMetadata(lang: Lang, title: string, description: string, privatePage = false) {
  useEffect(() => {
    document.title = title;
    document.documentElement.lang = lang;
    document.documentElement.dir = lang === 'ar' ? 'rtl' : 'ltr';
    const setMeta = (selector: string, attribute: 'name' | 'property', key: string, content: string) => {
      let meta = document.querySelector<HTMLMetaElement>(selector);
      if (!meta) {
        meta = document.createElement('meta');
        meta.setAttribute(attribute, key);
        document.head.appendChild(meta);
      }
      meta.content = content;
    };
    const pageUrl = `${window.location.origin}${basePath}${window.location.pathname}`;
    const imageUrl = `${window.location.origin}${basePath}/saidi-logo.jpg`;
    setMeta('meta[name="description"]', 'name', 'description', description);
    setMeta('meta[property="og:title"]', 'property', 'og:title', title);
    setMeta('meta[property="og:description"]', 'property', 'og:description', description);
    setMeta('meta[property="og:url"]', 'property', 'og:url', pageUrl);
    setMeta('meta[property="og:image"]', 'property', 'og:image', imageUrl);
    setMeta('meta[name="twitter:title"]', 'name', 'twitter:title', title);
    setMeta('meta[name="twitter:description"]', 'name', 'twitter:description', description);
    setMeta('meta[name="twitter:image"]', 'name', 'twitter:image', imageUrl);
    setMeta('meta[name="robots"]', 'name', 'robots', privatePage ? 'noindex, nofollow' : 'index, follow');
    let canonical = document.querySelector<HTMLLinkElement>('link[rel="canonical"]');
    if (!canonical) {
      canonical = document.createElement('link');
      canonical.rel = 'canonical';
      document.head.appendChild(canonical);
    }
    canonical.href = pageUrl;
  }, [lang, title, description, privatePage]);
}
function LanguageSwitch({ lang, setLang }: { lang: Lang; setLang: (l: Lang) => void }) {
  return <button data-testid="button-language" className="lang-switch" onClick={() => setLang(lang === 'ar' ? 'en' : 'ar')} aria-label="Switch language">{lang === 'ar' ? 'EN' : 'عربي'}</button>;
}
function Logo({ compact = false, logoUrl }: { compact?: boolean; logoUrl?: string | null }) {
  return <Link href="/" className={`brand-lockup ${compact ? 'compact' : ''}`} data-testid="link-home"><img src={logoUrl || `${basePath}/saidi-logo.jpg`} alt="Saidi Watches" /><span>SAIDI <i>WATCHES</i></span></Link>;
}
function Shell({ children, lang, setLang }: { children: ReactNode; lang: Lang; setLang: (l: Lang) => void }) {
  const c = t[lang];
  const [menu, setMenu] = useState(false);
  const business = useGetBusinessSettings();
  const location = lang === 'ar' ? business.data?.locationAr || c.location : business.data?.locationEn || c.location;
  const instagram = business.data?.instagramUrl;
  const phone = business.data?.whatsappNumber?.replace(/[^\d]/g, '');
  return <div className="site-shell">
    <div className="topline"><span><MapPin size={13} />{location}</span><span>SAIDI WATCHES <b>·</b> AMMAN</span></div>
    <header className="site-header">
      <button className="mobile-menu" onClick={() => setMenu(!menu)} data-testid="button-menu" aria-label="Open menu">{menu ? <X /> : <Menu />}</button>
      <Logo logoUrl={business.data?.logoUrl} />
      <nav className={menu ? 'open' : ''}>
        <Link href="/watches" onClick={() => setMenu(false)} data-testid="link-watches">{c.navWatches}</Link>
        <Link href="/sell" className="nav-sell" onClick={() => setMenu(false)} data-testid="link-sell">{c.navSell}<ArrowUpRight size={15} /></Link>
        <Link href="/#about" onClick={() => setMenu(false)} data-testid="link-about">{c.navAbout}</Link>
      </nav>
      <LanguageSwitch lang={lang} setLang={setLang} />
    </header>
    {children}
    <footer className="site-footer">
      <div className="footer-main"><div><Logo compact /><p>{c.footerText}</p></div>
        <div className="footer-links"><Link href="/watches" data-testid="footer-watches">{c.navWatches}</Link><Link href="/sell" data-testid="footer-sell">{c.navSell}</Link><Link href="/privacy" data-testid="footer-privacy">{c.privacy}</Link></div>
        <div className="footer-location"><span><MapPin size={15} />{location}</span>{instagram && <a href={instagram} target="_blank" rel="noreferrer" data-testid="link-instagram"><Instagram size={16} /> Instagram <ArrowUpRight size={13} /></a>}</div>
      </div>
      <div className="footer-bottom"><span>© {new Date().getFullYear()} SAIDI WATCHES</span><Link href="/admin" data-testid="link-admin">Admin</Link><span>{c.location}</span></div>
    </footer>
  </div>;
}
function ImagePlaceholder({ small = false, lang }: { small?: boolean; lang: Lang }) {
  return <div className={`watch-empty ${small ? 'small' : ''}`} data-testid="empty-watch-image"><div className="empty-ring"><WatchIcon strokeWidth={1} /></div><span>{t[lang].noImage}</span></div>;
}
function LoadingState({ lang }: { lang: Lang }) {
  return <div className="loading-state" aria-label={t[lang].loading} data-testid="loading-state"><div className="skeleton sk-title" /><div className="skeleton sk-line" /><div className="skeleton sk-card" /></div>;
}
function ErrorState({ lang, retry }: { lang: Lang; retry: () => void }) {
  return <div className="error-state" data-testid="error-state"><CircleAlert /><b>{t[lang].error}</b><button onClick={retry} className="button button-outline" data-testid="button-retry">{t[lang].retry}</button></div>;
}
function WatchCard({ watch, lang }: { watch: Watch; lang: Lang }) {
  return <Link href={`/watches/${watch.id}`} className="watch-card" data-testid={`card-watch-${watch.id}`}>
    <div className="watch-card-image">{watch.imagePaths[0] ? <img src={watch.imagePaths[0]} alt={`${watch.brand}${watch.model ? ` ${watch.model}` : ''}`} width="720" height="720" loading="lazy" data-testid={`img-watch-${watch.id}`} /> : <ImagePlaceholder lang={lang} />}{watch.featured && <span className="featured-tag">{lang === 'ar' ? 'مختارة' : 'FEATURED'}</span>}</div>
    <div className="watch-card-info"><div><span className="watch-brand">{watch.brand}</span>{watch.model && <span className="watch-model latin"><bdi>{watch.model}</bdi></span>}</div>
      <span className="watch-card-price latin"><bdi>{money(watch.price, lang)} JOD</bdi><ArrowUpRight size={17} /></span></div>
    <div className="watch-card-meta"><span>{conditionName(watch.condition, lang)}</span><span className={`availability-dot ${watch.availability.toLowerCase()}`}>{availabilityName(watch.availability, lang)}</span></div>
  </Link>;
}
function HomePage({ lang, setLang }: { lang: Lang; setLang: (l: Lang) => void }) {
  const c = t[lang]; const query = useGetWatchHighlights(); const business = useGetBusinessSettings();
  const featured = query.data?.featured || [];
  const phone = business.data?.whatsappNumber?.replace(/[^\d]/g, '');
  const location = lang === 'ar' ? business.data?.locationAr || c.location : business.data?.locationEn || c.location;
  const mapLocation = '31.9517142,35.9352493';
  const heroTitle = lang === 'ar' ? business.data?.headlineAr || 'ساعات الصعيدي' : business.data?.headlineEn || c.heroTitle;
  const heroSubtitle = lang === 'ar' ? business.data?.subtitleAr || 'بيع وشراء الساعات في قلب عمّان' : business.data?.subtitleEn || 'Buy and sell watches in the heart of Amman';
  const heroSupport = lang === 'ar' ? business.data?.supportTextAr || 'تصفح مجموعتنا من الساعات الجديدة والمستعملة، أو اعرض ساعتك للبيع واحصل على عرض سعر منا.' : business.data?.supportTextEn || c.heroSub;
  usePageMetadata(
    lang,
    lang === 'ar' ? 'ساعات الصعيدي | بيع وشراء الساعات في عمّان' : 'Saidi Watches | Buy and Sell Watches in Amman',
    lang === 'ar' ? 'تصفح ساعات جديدة ومستعملة من ساعات الصعيدي في وسط البلد، عمّان. اعرض ساعتك للبيع وتواصل معنا مباشرة.' : 'Browse new and pre-owned watches at Saidi Watches in Downtown Amman. Offer your watch for evaluation and contact our team directly.',
  );
  return <Shell lang={lang} setLang={setLang}>
    <main>
      <section className="hero">
        <div className="hero-copy reveal"><span className="eyebrow"><i />{c.heroEyebrow}</span><h1>{heroTitle.split('\n').map((line, i) => <span key={line}>{line}{i === 0 && heroTitle.includes('\n') && <br />}</span>)}</h1><p>{heroSubtitle}<br />{heroSupport}</p>
          <div className="hero-actions"><Link href="/watches" className="button button-dark" data-testid="button-browse">{c.browse}<ArrowLeft size={17} /></Link><Link href="/sell" className="text-link" data-testid="button-sell">{c.sell}<ArrowUpRight size={16} /></Link></div>
          <div className="hero-footnote"><span className="gold-rule" />{location}</div>
        </div>
        <div className="hero-visual"><div className="hero-image" role="img" aria-label="Saidi Watches boutique mark" /><div className="hero-stamp"><span>SAIDI</span><i>WATCHES · AMMAN</i><div className="stamp-line" /><span>DOWNTOWN AMMAN</span></div><div className="hero-side-label">DOWNTOWN <b>·</b> AMMAN</div></div>
      </section>
      <section className="sell-banner">
        <div className="sell-banner-main">
          <div className="sell-banner-mark"><WatchIcon strokeWidth={1} /></div>
          <div><span className="eyebrow">{lang === 'ar' ? 'بِع ساعتك مع الصعيدي' : 'SELL WITH SAIDI'}</span><h2>{c.sellTitle}</h2><p>{c.sellSub}</p></div>
          <Link href="/sell" className="button button-gold" data-testid="button-sell-cta">{c.sellCta}<ArrowLeft size={16} /></Link>
        </div>
      </section>
      <section className="store-section">
        <div className="sell-location" id="about">
          <div className="sell-location-copy">
            <span className="eyebrow">{lang === 'ar' ? 'وسط البلد · عمّان' : 'DOWNTOWN · AMMAN'}</span>
            <h3>{lang === 'ar' ? 'زورونا في محلنا' : 'Visit our store'}</h3>
            <p>{location}</p>
            <a className="button button-outline" href="https://maps.app.goo.gl/zDuQ1gaKTbvuUYrRA" target="_blank" rel="noopener noreferrer" data-testid="link-open-map">{lang === 'ar' ? 'افتح الموقع على خرائط Google' : 'Open location in Google Maps'}<ArrowUpRight size={16} /></a>
            <div className="visit-socials">{business.data?.instagramUrl && <a href={business.data.instagramUrl} target="_blank" rel="noopener noreferrer" data-testid="link-visit-instagram"><Instagram size={16} />Instagram</a>}{phone && <a href={`https://wa.me/${phone}`} target="_blank" rel="noopener noreferrer" data-testid="link-visit-whatsapp"><MessageCircle size={16} />WhatsApp</a>}</div>
          </div>
          <div>
            <div className="store-gallery">
              <figure className="store-photo">
                <img src="/storefront.jpg" alt={lang === 'ar' ? 'واجهة محل القصر المثالي للساعات في عمّان' : 'Entrance to Ideal Palace Watches in Amman'} loading="lazy" />
                <figcaption>{lang === 'ar' ? 'القصر المثالي للساعات · عمّان' : 'IDEAL PALACE WATCHES · AMMAN'}</figcaption>
              </figure>
              <figure className="store-photo">
                <img src="/store-interior.jpg" alt={lang === 'ar' ? 'من داخل محل القصر المثالي للساعات' : 'Inside Ideal Palace Watches'} loading="lazy" />
                <figcaption>{lang === 'ar' ? 'من داخل المتجر' : 'INSIDE THE STORE'}</figcaption>
              </figure>
            </div>
            <a className="store-gallery-credit" href="https://share.google/bLqxhLA3QI4Brstol" target="_blank" rel="noopener noreferrer">{lang === 'ar' ? 'عرض صور المتجر على Google Maps' : 'View store photos on Google Maps'}<ArrowUpRight size={14} /></a>
          </div>
        </div>
      </section>
      <section className="collection-section" id="collection">
        <div className="section-heading"><div><span className="eyebrow">{lang === 'ar' ? 'مختارات ساعات الصعيدي' : 'SAIDI SELECTION'}</span><h2>{lang === 'ar' ? 'الساعات المميزة' : 'Featured watches'}</h2></div><Link className="text-link" href="/watches" data-testid="link-all-watches">{c.all}<ArrowLeft size={16} /></Link></div>
        {query.isLoading ? <div className="skeleton-grid"><div className="skeleton sk-card" /><div className="skeleton sk-card" /></div>
          : query.isError ? <ErrorState lang={lang} retry={() => query.refetch()} />
          : featured.length ? <div className="watch-grid">{featured.slice(0, 3).map(w => <WatchCard key={w.id} watch={w} lang={lang} />)}</div>
          : <div className="empty-collection"><div className="empty-collection-mark"><WatchIcon strokeWidth={1} /></div><div><span className="eyebrow">{c.current}</span><h3>{c.emptyTitle}</h3><p>{c.emptyText}</p><Link className="button button-outline" href="/watches" data-testid="button-view-collection">{c.view}<ArrowLeft size={15} /></Link></div></div>}
        {featured.length > 0 && <div className="collection-bottom"><span>01 — {featured.length.toString().padStart(2, '0')}</span><Link href="/watches" className="button button-outline" data-testid="button-view-collection">{c.view}<ArrowLeft size={16} /></Link></div>}
      </section>
    </main>
  </Shell>;
}
function WatchesPage({ lang, setLang }: { lang: Lang; setLang: (l: Lang) => void }) {
  const c = t[lang];
  usePageMetadata(
    lang,
    lang === 'ar' ? 'الساعات المتاحة في عمّان | ساعات الصعيدي' : 'Available Watches in Amman | Saidi Watches',
    lang === 'ar' ? 'اكتشف الساعات الجديدة والمستعملة المتاحة لدى ساعات الصعيدي في وسط البلد، عمّان.' : 'Browse new and pre-owned watches available from Saidi Watches in Downtown Amman.',
  );
  const [search, setSearch] = useState(''); const [brand, setBrand] = useState(''); const [condition, setCondition] = useState('');
  const [availability, setAvailability] = useState(''); const [sort, setSort] = useState('newest');
  const params = useMemo(() => ({ search: search || undefined, brand: brand || undefined, condition: condition ? condition as typeof WatchCondition[keyof typeof WatchCondition] : undefined, availability: availability ? availability as typeof WatchAvailability[keyof typeof WatchAvailability] : undefined, sort: sort as 'newest' | 'price_asc' | 'price_desc' }), [search, brand, condition, availability, sort]);
  const q = useGetWatches(params); const items = q.data?.items || [];
  const brands = [...new Set(items.map(w => w.brand))];
  return <Shell lang={lang} setLang={setLang}><main className="catalog-page">
    <div className="page-heading"><span className="eyebrow">{c.current}</span><h1>{c.all}</h1><p>{c.currentSub}</p></div>
    <div className="catalog-controls">
      <label className="search-field"><Search size={18} /><input data-testid="input-search-watches" value={search} onChange={e => setSearch(e.target.value)} placeholder={c.search} /></label>
      <div className="filter-field"><SlidersHorizontal size={16} /><select data-testid="select-brand-filter" value={brand} onChange={e => setBrand(e.target.value)}><option value="">{c.allBrands}</option>{brands.map(b => <option key={b}>{b}</option>)}</select></div>
      <select data-testid="select-condition-filter" value={condition} onChange={e => setCondition(e.target.value)}><option value="">{c.allConditions}</option>{Object.values(WatchCondition).map(v => <option key={v} value={v}>{conditionName(v, lang)}</option>)}</select>
      <select data-testid="select-availability-filter" value={availability} onChange={e => setAvailability(e.target.value)}><option value="">{c.availability}</option>{Object.values(WatchAvailability).map(v => <option key={v}>{v}</option>)}</select>
      <select data-testid="select-sort" value={sort} onChange={e => setSort(e.target.value)}><option value="newest">{c.newest}</option><option value="price_asc">{c.lowHigh}</option><option value="price_desc">{c.highLow}</option></select>
    </div>
    <div className="catalog-count"><span>{q.data?.total ?? 0} {c.results}</span><span className="catalog-count-line" /></div>
    {q.isLoading ? <div className="skeleton-grid">{[0,1,2].map(x => <div className="skeleton sk-card" key={x} />)}</div>
      : q.isError ? <ErrorState lang={lang} retry={() => q.refetch()} />
      : items.length ? <div className="watch-grid catalog-grid">{items.map(w => <WatchCard key={w.id} watch={w} lang={lang} />)}</div>
      : <div className="catalog-empty"><ImageOff /><h2>{c.noResults}</h2><button className="text-link" onClick={() => {setSearch('');setBrand('');setCondition('');setAvailability('');}} data-testid="button-clear-filters">{c.clear}<ArrowUpRight size={15} /></button></div>}
  </main></Shell>;
}
function WatchDetailPage({ id, lang, setLang }: { id: string; lang: Lang; setLang: (l: Lang) => void }) {
  const c = t[lang]; const q = useGetWatch(id, { query: { queryKey: getGetWatchQueryKey(id) } });
  const business = useGetBusinessSettings();
  if (q.isLoading) return <Shell lang={lang} setLang={setLang}><LoadingState lang={lang} /></Shell>;
  if (q.isError || !q.data) return <Shell lang={lang} setLang={setLang}><main className="catalog-page"><ErrorState lang={lang} retry={() => q.refetch()} /></main></Shell>;
  const w = q.data;
  usePageMetadata(
    lang,
    `${w.brand}${w.model ? ` ${w.model}` : ''} | ${lang === 'ar' ? 'ساعات الصعيدي' : 'Saidi Watches'}`,
    w.description,
  );
  return <Shell lang={lang} setLang={setLang}><main className="detail-page"><Link href="/watches" className="back-link" data-testid="link-back-watches"><ArrowRight size={16} />{c.back}</Link><div className="detail-layout">
    <div className="detail-image">{w.imagePaths.length ? <div className="detail-gallery">{w.imagePaths.map((path, index) => <img key={`${path}-${index}`} src={path} alt={`${w.brand}${w.model ? ` ${w.model}` : ''} ${lang === 'ar' ? 'صورة' : 'photo'} ${index + 1}`} width="960" height="960" loading={index === 0 ? 'eager' : 'lazy'} data-testid={`img-watch-detail-${index}`} />)}</div> : <ImagePlaceholder lang={lang} />}</div><div className="detail-copy"><span className="eyebrow">{w.brand}</span><h1>{w.model ? <bdi className="latin">{w.model}</bdi> : w.brand}</h1>
      <div className="detail-price latin"><bdi>{money(w.price, lang)} JOD</bdi></div><p className="detail-description">{w.description}</p>
      <div className="detail-specs"><div><span>{c.condition}</span><b>{conditionName(w.condition, lang)}</b></div><div><span>{c.availability}</span><b>{availabilityName(w.availability, lang)}</b></div>{w.referenceNumber && <div><span>{c.reference}</span><bdi className="latin">{w.referenceNumber}</bdi></div>}</div>
      {business.data?.whatsappNumber ? <a className="button button-dark full-button" href={`https://wa.me/${business.data.whatsappNumber.replace(/[^\d]/g, '')}?text=${encodeURIComponent(`${w.brand} ${w.model || ''} · ${money(w.price, lang)} JOD · ${window.location.origin}${window.location.pathname}`)}`} target="_blank" rel="noopener noreferrer" data-testid="button-inquire-watch">{c.contact}<ArrowUpRight size={17} /></a> : <a className="button button-dark full-button" href={business.data?.instagramUrl || 'https://www.instagram.com/saidi.watches/'} target="_blank" rel="noopener noreferrer" data-testid="button-inquire-watch">{c.contact}<ArrowUpRight size={17} /></a>}
    </div></div></main></Shell>;
}
function SellPage({ lang, setLang }: { lang: Lang; setLang: (l: Lang) => void }) {
  const c = t[lang]; const mutation = useCreateWatchSubmission(); const [receipt, setReceipt] = useState<string | null>(null); const [error, setError] = useState('');
  function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault(); setError('');
    const f = new FormData(e.currentTarget);
    mutation.mutate({ data: {
      fullName: String(f.get('fullName')), whatsapp: String(f.get('whatsapp')), brand: String(f.get('brand')),
      model: String(f.get('model') || '') || null, condition: String(f.get('condition')) as typeof WatchCondition[keyof typeof WatchCondition],
      working: f.get('working') === 'on', hasBoxAndPapers: f.get('box') === 'on',
      expectedPrice: f.get('expectedPrice') ? Number(f.get('expectedPrice')) : null, description: String(f.get('description')),
      imagePaths: [], consent: true, website: '',
    } }, { onSuccess: result => setReceipt(result.reference), onError: () => setError(c.error) });
  }
  return <Shell lang={lang} setLang={setLang}><main className="sell-page"><div className="sell-heading"><span className="eyebrow">SELL WITH SAIDI / AMMAN</span><h1>{c.sellFormTitle}</h1><p>{c.sellFormSub}</p></div>
    {receipt ? <div className="success-panel" data-testid="submission-success"><CheckCircle2 size={38} /><span className="eyebrow">{c.successTitle}</span><p>{c.successText}</p><span>{c.successReference}</span><strong className="latin" data-testid="text-submission-reference"><bdi>{receipt}</bdi></strong><Link href="/" className="button button-dark" data-testid="link-success-home">{c.back}<ArrowLeft size={16} /></Link></div>
      : <form className="sell-form" onSubmit={submit} data-testid="form-sell-watch">
      <div className="form-note"><ImageOff size={19} /><div><b>{c.photoUnavailable}</b><p>{c.photoExplain}</p></div></div>
      <fieldset><legend>{c.contactInfo}</legend><div className="form-grid"><label>{c.yourName}<input required name="fullName" minLength={2} maxLength={150} data-testid="input-full-name" /></label><label>{c.whatsapp}<input required name="whatsapp" type="tel" minLength={6} maxLength={40} placeholder="+962 7X XXX XXXX" data-testid="input-whatsapp" /></label></div></fieldset>
      <fieldset><legend>{c.watchInfo}</legend><div className="form-grid"><label>{c.brandLabel}<input required name="brand" maxLength={100} data-testid="input-watch-brand" /></label><label>{c.model}<input name="model" maxLength={120} data-testid="input-watch-model" /></label><label>{c.conditionLabel}<select name="condition" defaultValue="Good" data-testid="select-watch-condition">{Object.values(WatchCondition).map(v => <option key={v} value={v}>{conditionName(v, lang)}</option>)}</select></label><label>{c.expectedPrice}<input name="expectedPrice" type="number" min="0" step="1" data-testid="input-expected-price" /></label></div>
        <div className="check-row"><label className="check-label"><input type="checkbox" name="working" defaultChecked data-testid="input-working" />{c.working}</label><label className="check-label"><input type="checkbox" name="box" data-testid="input-box-papers" />{c.box}</label></div>
        <label>{c.description}<textarea name="description" required minLength={1} maxLength={5000} rows={5} placeholder={c.descriptionPlaceholder} data-testid="input-watch-description" /></label>
      </fieldset>
      <label className="check-label consent"><input required type="checkbox" data-testid="input-consent" />{c.consent} <Link href="/privacy" data-testid="link-privacy-consent">{c.privacy}</Link></label>
      {error && <div className="inline-error" role="alert" data-testid="status-submit-error">{error}</div>}
      <button className="button button-dark submit-button" type="submit" disabled={mutation.isPending} data-testid="button-submit-inquiry">{mutation.isPending ? c.sending : c.send}<ArrowLeft size={16} /></button>
    </form>}
  </main></Shell>;
}
function PrivacyPage({ lang, setLang }: { lang: Lang; setLang: (l: Lang) => void }) {
  const c = t[lang]; return <Shell lang={lang} setLang={setLang}><main className="privacy-page"><span className="eyebrow">SAIDI WATCHES / PRIVACY</span><h1>{c.privacyTitle}</h1><p>{c.privacyBody}</p><p>{c.contactPrivacy}</p><Link href="/sell" className="button button-outline" data-testid="link-privacy-sell">{c.sellCta}<ArrowLeft size={16} /></Link></main></Shell>;
}
function WatchEditor({ watch, close, lang }: { watch?: Watch; close: () => void; lang: Lang }) {
  const c = t[lang]; const qc = useQueryClient(); const create = useCreateWatch(); const update = useUpdateWatch();
  function save(e: FormEvent<HTMLFormElement>) {
    e.preventDefault(); const f = new FormData(e.currentTarget);
    const data: WatchInput = {
      brand: String(f.get('brand')), model: String(f.get('model') || '') || null, referenceNumber: String(f.get('referenceNumber') || '') || null,
      price: Number(f.get('price')), originalPrice: f.get('originalPrice') ? Number(f.get('originalPrice')) : null,
      description: String(f.get('description')), condition: String(f.get('condition')) as typeof WatchCondition[keyof typeof WatchCondition],
      availability: String(f.get('availability')) as typeof WatchAvailability[keyof typeof WatchAvailability],
      imagePaths: [], featured: f.get('featured') === 'on',
    };
    const success = () => { qc.invalidateQueries({ queryKey: getGetWatchesQueryKey() }); qc.invalidateQueries({ queryKey: getGetWatchHighlightsQueryKey() }); qc.invalidateQueries({ queryKey: getGetAdminDashboardQueryKey() }); close(); };
    if (watch) update.mutate({ id: watch.id, data }, { onSuccess: success });
    else create.mutate({ data }, { onSuccess: success });
  }
  return <div className="modal-shade" role="presentation" onMouseDown={e => e.target === e.currentTarget && close()}><section className="editor-modal" role="dialog" aria-modal="true" aria-labelledby="editor-heading"><div className="modal-head"><div><span className="eyebrow">SAIDI / INVENTORY</span><h2 id="editor-heading">{watch ? c.editWatch : c.addWatch}</h2></div><button className="icon-button" onClick={close} data-testid="button-close-editor"><X /></button></div>
    <form onSubmit={save} className="admin-form"><div className="form-note slim"><ImageOff size={18} /><span>{c.noPhotoNote}</span></div><div className="form-grid">
      <label>{c.brandLabel}<input name="brand" required defaultValue={watch?.brand} data-testid="input-admin-watch-brand" /></label><label>{c.model}<input name="model" defaultValue={watch?.model || ''} data-testid="input-admin-watch-model" /></label>
      <label>{c.referenceNumber}<input name="referenceNumber" defaultValue={watch?.referenceNumber || ''} data-testid="input-reference-number" /></label><label>{c.price} (JOD)<input name="price" type="number" min="0" step="1" required defaultValue={watch?.price ?? ''} data-testid="input-admin-watch-price" /></label>
      <label>{c.originalPrice}<input name="originalPrice" type="number" min="0" step="1" defaultValue={watch?.originalPrice || ''} data-testid="input-original-price" /></label>
      <label>{c.conditionWatch}<select name="condition" defaultValue={watch?.condition || 'Good'} data-testid="select-admin-condition">{Object.values(WatchCondition).map(v => <option key={v}>{v}</option>)}</select></label>
      <label>{c.availabilityLabel}<select name="availability" defaultValue={watch?.availability || 'Available'} data-testid="select-admin-availability">{Object.values(WatchAvailability).map(v => <option key={v}>{v}</option>)}</select></label>
    </div><label>{c.descriptionWatch}<textarea name="description" required rows={4} defaultValue={watch?.description} data-testid="input-admin-description" /></label>
    <label className="check-label"><input type="checkbox" name="featured" defaultChecked={watch?.featured} data-testid="input-admin-featured" />{c.featured}</label>
    <div className="modal-actions"><button type="button" className="button button-outline" onClick={close} data-testid="button-cancel-watch">{c.cancel}</button><button className="button button-dark" disabled={create.isPending || update.isPending} data-testid="button-save-watch"><Save size={15} />{c.saveSettings}</button></div></form>
  </section></div>;
}
function AdminPage({ lang, setLang }: { lang: Lang; setLang: (l: Lang) => void }) {
  const c = t[lang]; const qc = useQueryClient(); const [tab, setTab] = useState('dashboard'); const [status, setStatus] = useState(''); const [selected, setSelected] = useState(''); const [editing, setEditing] = useState<Watch | null | 'new'>(null);
  const dashboard = useGetAdminDashboard(); const watches = useGetWatches({}); const submissions = useGetAdminWatchSubmissions(status ? { status: status as typeof SubmissionStatus[keyof typeof SubmissionStatus] } : undefined);
  const selectedQ = useGetAdminWatchSubmission(selected, { query: { enabled: !!selected, queryKey: getGetAdminWatchSubmissionQueryKey(selected) } });
  const archive = useArchiveWatch(); const updateSub = useUpdateAdminWatchSubmission(); const settingsQ = useGetBusinessSettings();
  const [notice, setNotice] = useState(''); const [notes, setNotes] = useState(''); const [offer, setOffer] = useState(''); const [subStatus, setSubStatus] = useState('New');
  useEffect(() => { const s = selectedQ.data; if (s) { setNotes(s.internalNotes || ''); setOffer(s.purchaseOffer == null ? '' : String(s.purchaseOffer)); setSubStatus(s.status); } }, [selectedQ.data]);
  const settingsUpdate = useUpdateBusinessSettings();
  const d = dashboard.data;
  const tabs = [{ id: 'dashboard', label: c.dashboard, icon: <LayoutDashboard /> }, { id: 'watches', label: c.inventory, icon: <WatchIcon /> }, { id: 'submissions', label: c.submissions, icon: <ClipboardList /> }, { id: 'settings', label: c.settings, icon: <Settings /> }];
  function saveSub() {
    if (!selected) return;
    updateSub.mutate({ id: selected, data: { status: subStatus as typeof SubmissionStatus[keyof typeof SubmissionStatus], internalNotes: notes || null, purchaseOffer: offer ? Number(offer) : null } }, {
      onSuccess: () => { qc.invalidateQueries({ queryKey: getGetAdminWatchSubmissionsQueryKey() }); qc.invalidateQueries({ queryKey: getGetAdminWatchSubmissionQueryKey(selected) }); qc.invalidateQueries({ queryKey: getGetAdminDashboardQueryKey() }); setNotice(c.saved); }
    });
  }
  const unauth = dashboard.isError && (dashboard.error as any)?.status === 401;
  return <div className="admin-shell" dir={lang === 'ar' ? 'rtl' : 'ltr'}>
    <header className="admin-topbar"><Logo compact /><div className="admin-top-right"><span className="admin-pill"><i />{c.admin}</span><LanguageSwitch lang={lang} setLang={setLang} /><Link href="/" className="admin-home-link" data-testid="link-admin-home"><LogOut size={15} />{c.back}</Link></div></header>
    {unauth ? <main className="admin-signin"><span className="eyebrow">SAIDI / PRIVATE</span><div className="admin-signin-icon"><Shield /></div><h1>{c.admin}</h1><p>{c.adminNotice}</p><a href="/sign-in?redirect_url=%2Fadmin" className="button button-dark" data-testid="link-admin-sign-in">{c.signIn}<ArrowLeft size={16} /></a></main>
      : <div className="admin-layout"><aside className="admin-sidebar"><div className="admin-sidebar-label">WORKSPACE <span>AMMAN</span></div>{tabs.map(item => <button key={item.id} className={`admin-tab ${tab === item.id ? 'active' : ''}`} onClick={() => { setTab(item.id); setSelected(''); }} data-testid={`tab-admin-${item.id}`}>{item.icon}{item.label}{tab === item.id && <ArrowLeft size={14} />}</button>)}<div className="sidebar-foot"><span className="live-dot" />{lang === 'ar' ? 'جلسة إدارة' : 'ADMIN SESSION'}</div></aside>
        <main className="admin-main">
          <div className="admin-page-title"><div><span className="eyebrow">SAIDI WATCHES / ADMIN</span><h1>{tabs.find(x => x.id === tab)?.label}</h1></div>{tab === 'watches' && <button className="button button-dark" onClick={() => setEditing('new')} data-testid="button-add-watch"><Plus size={17} />{c.addWatch}</button>}</div>
          {notice && <div className="admin-notice" data-testid="status-admin-notice"><Check size={16} />{notice}<button onClick={() => setNotice('')} aria-label="Close notice"><X size={14} /></button></div>}
          {tab === 'dashboard' && <>{dashboard.isLoading ? <LoadingState lang={lang} /> : dashboard.isError ? <ErrorState lang={lang} retry={() => dashboard.refetch()} /> : <div className="stats-grid">{[
            [lang === 'ar' ? 'متاحة' : 'Available', d?.availableWatches ?? 0, 'AVAILABLE'], [lang === 'ar' ? 'محجوزة' : 'Reserved', d?.reservedWatches ?? 0, 'RESERVED'], [lang === 'ar' ? 'مباعة' : 'Sold', d?.soldWatches ?? 0, 'SOLD'], [lang === 'ar' ? 'طلبات جديدة' : 'New inquiries', d?.newSubmissions ?? 0, 'NEW'], [lang === 'ar' ? 'قيد المراجعة' : 'In review', d?.reviewingSubmissions ?? 0, 'REVIEWING'],
          ].map(([label, value, key]) => <div className="stat-card" key={key}><span>{label}</span><strong className="latin" data-testid={`stat-${String(key).toLowerCase()}`}>{value}</strong><small>SAIDI / {key}</small></div>)}</div>}
          <div className="admin-overview-bottom"><div className="admin-panel"><div className="panel-heading"><div><span className="eyebrow">01 / INVENTORY</span><h2>{c.inventory}</h2></div><button className="panel-link" onClick={() => setTab('watches')} data-testid="button-open-inventory">{c.all}<ArrowLeft size={14} /></button></div><p>{watches.data?.total ?? 0} {c.results}</p></div>
          <div className="admin-panel"><div className="panel-heading"><div><span className="eyebrow">02 / INQUIRIES</span><h2>{c.submissions}</h2></div><button className="panel-link" onClick={() => setTab('submissions')} data-testid="button-open-submissions">{c.all}<ArrowLeft size={14} /></button></div><p>{d?.newSubmissions ?? 0} {lang === 'ar' ? 'طلبات جديدة بانتظار المراجعة' : 'new inquiries to review'}</p></div></div></>}
          {tab === 'watches' && <section className="admin-panel inventory-panel">{watches.isLoading ? <LoadingState lang={lang} /> : watches.isError ? <ErrorState lang={lang} retry={() => watches.refetch()} /> : watches.data?.items.length ? <div className="admin-table-wrap"><table className="admin-table"><thead><tr><th>{c.brandLabel}</th><th>{c.price}</th><th>{c.availabilityLabel}</th><th>{c.conditionWatch}</th><th>{c.created}</th><th /></tr></thead><tbody>{watches.data.items.map(w => <tr key={w.id} data-testid={`row-admin-watch-${w.id}`}><td><b>{w.brand}</b><small className="latin"><bdi>{w.model || w.referenceNumber || '—'}</bdi></small></td><td className="latin"><bdi>{money(w.price, lang)} JOD</bdi></td><td>{w.availability}</td><td>{conditionName(w.condition, lang)}</td><td className="latin">{date(w.createdAt, lang)}</td><td className="row-actions"><button onClick={() => setEditing(w)} aria-label={c.editWatch} data-testid={`button-edit-watch-${w.id}`}><Pencil size={15} /></button><button onClick={() => { if (window.confirm(c.archiveConfirm)) archive.mutate({ id: w.id }, { onSuccess: () => { qc.invalidateQueries({ queryKey: getGetWatchesQueryKey() }); qc.invalidateQueries({ queryKey: getGetWatchHighlightsQueryKey() }); qc.invalidateQueries({ queryKey: getGetAdminDashboardQueryKey() }); } }); }} aria-label={c.archiveWatch} data-testid={`button-archive-watch-${w.id}`}><Archive size={15} /></button></td></tr>)}</tbody></table></div> : <div className="admin-empty"><ImageOff /><h2>{c.noWatches}</h2><p>{c.addFirst}</p><button className="button button-dark" onClick={() => setEditing('new')} data-testid="button-add-first-watch"><Plus size={16} />{c.addWatch}</button></div>}</section>}
          {tab === 'submissions' && <div className="submission-layout"><section className="admin-panel submissions-list"><div className="panel-heading"><div><span className="eyebrow">CUSTOMER INQUIRIES</span><h2>{c.submissions}</h2></div><select value={status} onChange={e => setStatus(e.target.value)} data-testid="select-submission-status"><option value="">{c.allStatuses}</option>{Object.values(SubmissionStatus).map(s => <option key={s}>{s}</option>)}</select></div>
            {submissions.isLoading ? <LoadingState lang={lang} /> : submissions.isError ? <ErrorState lang={lang} retry={() => submissions.refetch()} /> : submissions.data?.length ? submissions.data.map(s => <button key={s.id} className={`submission-row ${selected === s.id ? 'selected' : ''}`} onClick={() => setSelected(s.id)} data-testid={`button-submission-${s.id}`}><div className="submission-avatar">{s.brand.slice(0, 1).toUpperCase()}</div><div className="submission-main"><b>{s.fullName}</b><span>{s.brand}{s.model && <bdi className="latin"> · {s.model}</bdi>}</span><small className="latin">{s.reference} · {date(s.createdAt, lang)}</small></div><span className="status-chip">{statusName(s.status, lang)}</span></button>) : <div className="mini-empty"><ClipboardList /><p>{c.noSubmissions}</p></div>}</section>
            <section className="admin-panel submission-detail">{selected ? selectedQ.isLoading ? <LoadingState lang={lang} /> : selectedQ.isError ? <ErrorState lang={lang} retry={() => selectedQ.refetch()} /> : selectedQ.data ? <><div className="panel-heading"><div><span className="eyebrow">{selectedQ.data.reference}</span><h2>{c.adminDetail}</h2></div><span className="status-chip">{statusName(selectedQ.data.status, lang)}</span></div><SubmissionDetail submission={selectedQ.data} lang={lang} /><div className="admin-form detail-form"><label>{c.status}<select value={subStatus} onChange={e => setSubStatus(e.target.value)} data-testid="select-update-submission-status">{Object.values(SubmissionStatus).map(s => <option key={s}>{s}</option>)}</select></label><label>{c.offer}<input type="number" min="0" step="1" value={offer} onChange={e => setOffer(e.target.value)} data-testid="input-purchase-offer" /></label><label>{c.internalNotes}<textarea rows={4} value={notes} onChange={e => setNotes(e.target.value)} data-testid="input-internal-notes" /></label><button className="button button-dark" onClick={saveSub} disabled={updateSub.isPending} data-testid="button-save-submission">{c.updateSubmission}<Save size={15} /></button></div></> : null : <div className="detail-placeholder"><ClipboardList /><p>{lang === 'ar' ? 'اختر طلبًا لعرض التفاصيل' : 'Select an inquiry to see its details'}</p></div>}</section></div>}
          {tab === 'settings' && <SettingsPanel lang={lang} settings={settingsQ.data} loading={settingsQ.isLoading} error={settingsQ.isError} retry={() => settingsQ.refetch()} save={(data) => settingsUpdate.mutate({ data }, { onSuccess: () => { qc.invalidateQueries({ queryKey: getGetBusinessSettingsQueryKey() }); setNotice(c.saved); } })} pending={settingsUpdate.isPending} />}
        </main></div>}
    {editing && <WatchEditor watch={editing === 'new' ? undefined : editing} close={() => setEditing(null)} lang={lang} />}
  </div>;
}
function SubmissionDetail({ submission: s, lang }: { submission: WatchSubmission; lang: Lang }) {
  const c = t[lang]; return <div className="submission-info"><div className="submission-info-row"><span>{c.customer}</span><b>{s.fullName}</b></div><div className="submission-info-row"><span>{c.whatsapp}</span><a className="latin" href={`https://wa.me/${s.whatsapp.replace(/[^\d]/g, '')}`} target="_blank" rel="noreferrer" data-testid="link-customer-whatsapp">{s.whatsapp}<ExternalLink size={13} /></a></div><div className="submission-info-row"><span>{c.brandLabel} / {c.model}</span><b>{s.brand} <bdi className="latin">{s.model}</bdi></b></div><div className="submission-info-row"><span>{c.conditionLabel}</span><b>{conditionName(s.condition, lang)}</b></div><div className="submission-info-row"><span>{c.working}</span><b>{s.working ? c.workingYes : c.workingNo}</b></div><div className="submission-info-row"><span>{c.box}</span><b>{s.hasBoxAndPapers ? c.boxYes : c.boxNo}</b></div><div className="submission-info-row"><span>{c.expectedPrice}</span><b className="latin"><bdi>{s.expectedPrice == null ? '—' : `${money(s.expectedPrice, lang)} JOD`}</bdi></b></div><div className="submission-description"><span>{c.description}</span><p>{s.description}</p></div><div className="submission-info-row"><span>{c.created}</span><b className="latin">{date(s.createdAt, lang)}</b></div></div>;
}
function SettingsPanel({ lang, settings, loading, error, retry, save, pending }: { lang: Lang; settings?: any; loading: boolean; error: boolean; retry: () => void; save: (d: BusinessSettingsUpdate) => void; pending: boolean }) {
  const c = t[lang];
  function submit(e: FormEvent<HTMLFormElement>) { e.preventDefault(); const f = new FormData(e.currentTarget); save({ businessName: String(f.get('businessName')), arabicName: String(f.get('arabicName')), instagramUrl: String(f.get('instagramUrl')), whatsappNumber: String(f.get('whatsappNumber')) || null, locationAr: String(f.get('locationAr')), locationEn: String(f.get('locationEn')), headlineAr: String(f.get('headlineAr')), subtitleAr: String(f.get('subtitleAr')), supportTextAr: String(f.get('supportTextAr')) }); }
  if (loading) return <LoadingState lang={lang} />; if (error) return <ErrorState lang={lang} retry={retry} />;
  return <form className="admin-panel settings-form" onSubmit={submit} data-testid="form-business-settings"><div className="form-grid"><label>{c.businessName}<input name="businessName" defaultValue={settings?.businessName || ''} required data-testid="input-business-name" /></label><label>{c.arabicName}<input name="arabicName" defaultValue={settings?.arabicName || ''} required data-testid="input-arabic-name" /></label><label>{c.instagramUrl}<input name="instagramUrl" defaultValue={settings?.instagramUrl || ''} data-testid="input-instagram-url" /></label><label>{c.waNumber}<input name="whatsappNumber" defaultValue={settings?.whatsappNumber || ''} data-testid="input-store-whatsapp" /></label><label>{c.locationAr}<input name="locationAr" defaultValue={settings?.locationAr || ''} required data-testid="input-location-ar" /></label><label>{c.locationEn}<input name="locationEn" defaultValue={settings?.locationEn || ''} required data-testid="input-location-en" /></label><label>{c.headlineAr}<input name="headlineAr" defaultValue={settings?.headlineAr || ''} required data-testid="input-headline-ar" /></label><label>{c.subtitleAr}<input name="subtitleAr" defaultValue={settings?.subtitleAr || ''} required data-testid="input-subtitle-ar" /></label></div><label>{c.supportTextAr}<textarea name="supportTextAr" rows={4} defaultValue={settings?.supportTextAr || ''} required data-testid="input-support-text-ar" /></label><button className="button button-dark" disabled={pending} data-testid="button-save-settings"><Save size={15} />{c.saveSettings}</button></form>;
}
function NotFoundPage({ lang, setLang }: { lang: Lang; setLang: (l: Lang) => void }) {
  return <Shell lang={lang} setLang={setLang}><main className="not-found"><span className="eyebrow">SAIDI / AMMAN</span><strong>404</strong><h1>{lang === 'ar' ? 'هذه الصفحة غير موجودة' : 'This page is not here'}</h1><Link className="button button-dark" href="/" data-testid="link-not-found-home">{t[lang].back}<ArrowLeft size={16} /></Link></main></Shell>;
}
function RootApp() {
  const { lang, setLang } = useLanguage();
  return <Switch>
    <Route path="/"><HomePage lang={lang} setLang={setLang} /></Route>
    <Route path="/watches"><WatchesPage lang={lang} setLang={setLang} /></Route>
    <Route path="/watches/:id">{params => <WatchDetailPage id={params.id} lang={lang} setLang={setLang} />}</Route>
    <Route path="/sell"><SellPage lang={lang} setLang={setLang} /></Route>
    <Route path="/privacy"><PrivacyPage lang={lang} setLang={setLang} /></Route>
    <Route path="/admin"><AdminPage lang={lang} setLang={setLang} /></Route>
    <Route><NotFoundPage lang={lang} setLang={setLang} /></Route>
  </Switch>;
}
function App() {
  return <QueryClientProvider client={client}><TooltipProvider><ErrorBoundary><RootApp /></ErrorBoundary><Toaster /></TooltipProvider></QueryClientProvider>;
}
export default App;
