import { type ChangeEvent, type FormEvent, type ReactNode, createContext, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { QueryClient, QueryClientProvider, useQuery, useQueryClient } from '@tanstack/react-query';
import { ClerkProvider, SignIn, UserButton, useAuth } from '@clerk/react';
import { ErrorBoundary } from '@/components/error-boundary';
import * as DialogPrimitive from '@radix-ui/react-dialog';
import { Toaster } from '@/components/ui/toaster';
import { TooltipProvider } from '@/components/ui/tooltip';
import {
  useDeleteWatch, useCreateWatch, useCreateWatchSubmission, useGetAdminDashboard,
  useGetAdminWatchSubmission, useGetAdminWatchSubmissions, useGetBusinessSettings,
  useGetWatch, useGetWatchHighlights, useGetWatches, useUpdateAdminWatchSubmission,
  useDeleteAdminWatchSubmission,
  useUpdateBusinessSettings, useUpdateWatch, getGetWatchesQueryKey,
  getGetWatchHighlightsQueryKey, getGetWatchQueryKey, getGetAdminDashboardQueryKey,
  getGetAdminWatchSubmissionsQueryKey, getGetAdminWatchSubmissionQueryKey,
  getGetBusinessSettingsQueryKey,
} from '@workspace/api-client-react';
import type { Watch, WatchSubmission, WatchInput, WatchDeleteResponse, BusinessSettingsUpdate } from '@workspace/api-client-react';
import { WatchAvailability, WatchCondition, SubmissionStatus } from '@workspace/api-client-react';
import {
  ArrowLeft, ArrowRight, ArrowUpRight, Check,
  Instagram, MapPin, Menu, Search, Shield, SlidersHorizontal, Watch as WatchIcon,
  X, Plus, Pencil, Trash2, MessageCircle, LayoutDashboard, ClipboardList, Settings,
  ChevronLeft, ChevronRight, ZoomIn,
  ExternalLink, Save, CircleAlert, ImageOff, CheckCircle2,
} from 'lucide-react';
import { Link, Route, Switch, Router as WouterRouter, useLocation } from 'wouter';

const publicQueryClient = new QueryClient();
type Lang = 'ar' | 'en';
type CurrencyCode = 'JOD' | 'USD' | 'AED' | 'SAR' | 'EUR' | 'EGP';
type CurrencyRates = { base_code: 'JOD'; rates: Record<CurrencyCode, number> };
type CurrencyContextValue = {
  currency: CurrencyCode;
  setCurrency: (currency: CurrencyCode) => void;
  formatPrice: (value: number, lang: Lang) => string;
  ratesAvailable: boolean;
  ratesLoading: boolean;
};
const CurrencyContext = createContext<CurrencyContextValue | null>(null);
const currencyCodes: CurrencyCode[] = ['JOD', 'USD', 'AED', 'SAR', 'EUR', 'EGP'];
const currencyNames: Record<Lang, Record<CurrencyCode, string>> = {
  ar: { JOD: 'دينار أردني', USD: 'دولار أمريكي', AED: 'درهم إماراتي', SAR: 'ريال سعودي', EUR: 'يورو', EGP: 'جنيه مصري' },
  en: { JOD: 'Jordanian Dinar', USD: 'US Dollar', AED: 'UAE Dirham', SAR: 'Saudi Riyal', EUR: 'Euro', EGP: 'Egyptian Pound' },
};
const basePath = import.meta.env.BASE_URL.replace(/\/$/, '');
const defaultWhatsappNumber = '962797037754';
const defaultInstagramUrl = 'https://www.instagram.com/saidi.watches/';
const assetUrl = (path: string) => `${basePath}/${path.replace(/^\/+/, '')}`;
function safeExternalUrl(value?: string | null): string | undefined {
  if (!value) return undefined;
  try {
    const url = new URL(value);
    return url.protocol === 'https:' ? url.href : undefined;
  } catch {
    return undefined;
  }
}
function getHttpStatus(error: unknown): number | undefined {
  if (typeof error !== 'object' || error === null || !('status' in error)) return undefined;
  return typeof error.status === 'number' ? error.status : undefined;
}
function readSavedLanguage(): Lang {
  try {
    return localStorage.getItem('saidi-language') === 'en' ? 'en' : 'ar';
  } catch (error) {
    console.warn('Unable to read the saved language preference.', error);
    return 'ar';
  }
}
function readSavedCurrency(): CurrencyCode {
  try {
    const saved = localStorage.getItem('saidi-currency');
    return currencyCodes.includes(saved as CurrencyCode) ? saved as CurrencyCode : 'JOD';
  } catch (error) {
    console.warn('Unable to read the saved currency preference.', error);
    return 'JOD';
  }
}
function useCurrency() {
  const context = useContext(CurrencyContext);
  if (!context) throw new Error('Currency preferences must be used within CurrencyProvider.');
  return context;
}
function CurrencyProvider({ children }: { children: ReactNode }) {
  const [currency, setCurrency] = useState<CurrencyCode>(readSavedCurrency);
  const ratesQuery = useQuery({
    queryKey: ['currency-rates', 'JOD'],
    queryFn: async (): Promise<CurrencyRates> => {
      const response = await fetch('https://open.er-api.com/v6/latest/JOD');
      if (!response.ok) throw new Error(`Exchange-rate service returned ${response.status}.`);
      const body: unknown = await response.json();
      if (typeof body !== 'object' || body === null || !('result' in body) || body.result !== 'success' || !('base_code' in body) || body.base_code !== 'JOD' || !('rates' in body) || typeof body.rates !== 'object' || body.rates === null) {
        throw new Error('Exchange-rate service returned an invalid response.');
      }
      const rates = body.rates as Record<string, unknown>;
      const supportedRates = Object.fromEntries(
        currencyCodes.map((code) => [code, code === 'JOD' ? 1 : rates[code]]),
      ) as Record<CurrencyCode, number>;
      if (currencyCodes.some((code) => typeof supportedRates[code] !== 'number' || !Number.isFinite(supportedRates[code]) || supportedRates[code] <= 0)) {
        throw new Error('Exchange-rate service is missing a supported currency.');
      }
      return { base_code: 'JOD', rates: supportedRates };
    },
    staleTime: 6 * 60 * 60 * 1000,
    refetchInterval: 12 * 60 * 60 * 1000,
    retry: 1,
  });
  useEffect(() => {
    try {
      localStorage.setItem('saidi-currency', currency);
    } catch (error) {
      console.warn('Unable to save the currency preference.', error);
    }
  }, [currency]);
  const formatPrice = (value: number, lang: Lang) => {
    const effectiveCurrency = ratesQuery.data ? currency : 'JOD';
    const amount = value * (ratesQuery.data?.rates[effectiveCurrency] ?? 1);
    const formatted = new Intl.NumberFormat(lang === 'ar' ? 'ar-JO-u-nu-latn' : 'en-US', {
      numberingSystem: 'latn',
      style: 'currency',
      currency: effectiveCurrency,
      currencyDisplay: 'code',
      maximumFractionDigits: effectiveCurrency === 'JOD' ? 0 : 2,
    }).format(amount);
    return effectiveCurrency === 'JOD' ? formatted : `≈ ${formatted}`;
  }
  return <CurrencyContext.Provider value={{
    currency,
    setCurrency,
    formatPrice,
    ratesAvailable: !!ratesQuery.data,
    ratesLoading: ratesQuery.isLoading,
  }}>{children}</CurrencyContext.Provider>;
}
const watchCountries = [
  { en: 'Jordan', ar: 'الأردن' },
  { en: 'Saudi Arabia', ar: 'السعودية' },
  { en: 'United Arab Emirates', ar: 'الإمارات' },
  { en: 'Qatar', ar: 'قطر' },
  { en: 'Kuwait', ar: 'الكويت' },
  { en: 'Bahrain', ar: 'البحرين' },
  { en: 'Oman', ar: 'عُمان' },
  { en: 'Iraq', ar: 'العراق' },
  { en: 'Palestine', ar: 'فلسطين' },
  { en: 'Lebanon', ar: 'لبنان' },
  { en: 'Syria', ar: 'سوريا' },
  { en: 'Egypt', ar: 'مصر' },
  { en: 'Yemen', ar: 'اليمن' },
  { en: 'Iran', ar: 'إيران' },
  { en: 'Turkey', ar: 'تركيا' },
  { en: 'Other', ar: 'أخرى' },
] as const;

type WatchLocation = typeof watchCountries[number]['en'];
const t = {
  ar: {
    shop: 'الصعيدي للساعات', navWatches: 'الساعات', navSell: 'بيع ساعتك', navHome: 'الرئيسية', contactUs: 'تواصل معنا',
    location: 'وسط البلد، عمّان', heroEyebrow: 'أول ويبسايت أردني مختص بالساعات الثمينة المستعملة',
    heroTitle: 'الوقت يستحق\nاختيارًا يليق به.', heroSub: 'نشتري ونبيع الساعات الأصلية بعناية. اكتشف القطع المتاحة، أو أخبرنا عن ساعتك.',
    regionalService: 'نشتري الساعات من جميع أنحاء الشرق الأوسط، ونوفر شحنًا عالميًا للساعات.',
    regionalBuying: 'نشتري الساعات من جميع أنحاء الشرق الأوسط.',
    worldwideShipping: 'نوفر شحنًا عالميًا للساعات.',
    browse: 'تصفّح الساعات', sell: 'اعرض ساعتك للبيع', current: 'المعروض حاليًا',
    currentSub: 'قطع متاحة الآن من الصعيدي للساعات', all: 'كل الساعات', view: 'اكتشف القطع',
    emptyTitle: 'قريبًا، ستجد ساعتك هنا', emptyText: 'نعمل على تحديث المعروض. تواصل معنا أو أخبرنا عن الساعة التي تبحث عنها.',
    inquire: 'استفسر عبر واتساب', trustTitle: 'اختيار واعٍ، وتواصل مباشر',
    trust1: 'ساعات مختارة بعناية', trust1sub: 'تفاصيل واضحة لكل قطعة معروضة.',
    trust2: 'بيع وشراء ببساطة', trust2sub: 'ابدأ محادثة مباشرة مع فريقنا.',
    trust3: 'من قلب عمّان', trust3sub: 'وسط البلد، عمّان — نرحّب بتواصلك.',
    sellTitle: 'ساعة ما عدت تلبسها؟', sellSub: 'خلّينا نعرف عنها. بنراجع التفاصيل وبنرجعلك على واتساب.',
    sellCta: 'اعرض ساعتك علينا', footerText: 'ساعات مختارة. وتواصل على قدّ الثقة.',
    search: 'ابحث عن ماركة أو موديل', brand: 'الماركة', allBrands: 'كل الماركات',
    condition: 'الحالة', allConditions: 'كل الحالات', availability: 'التوفر',
    sort: 'ترتيب حسب', newest: 'الأحدث', lowHigh: 'السعر: الأقل أولًا', highLow: 'السعر: الأعلى أولًا',
    results: 'نتيجة', noResults: 'ما لقينا ساعات بهالمواصفات', clear: 'امسح الفلاتر',
    back: 'العودة للمعروض', backNavigation: 'رجوع', reference: 'الرقم المرجعي', status: 'الحالة', price: 'السعر',
    details: 'تفاصيل الساعة', contact: 'اسأل عن هذه الساعة', noImage: 'لا توجد صورة حاليًا',
    selectCurrency: 'اختر العملة', approximateConversion: 'تحويل تقريبي',
    priceConversionNote: 'السعر المحوّل تقريبي؛ السعر الأصلي بالدينار الأردني',
    exchangeRatesLoading: 'جارٍ تحميل أسعار العملات', exchangeRatesUnavailable: 'تعذر تحميل أسعار العملات؛ يعرض السعر بالدينار الأردني',
    priceInJod: 'السعر الأصلي',
    openPhotoViewer: 'تكبير الصورة', choosePhoto: 'اختر صورة الساعة', closePhotoViewer: 'إغلاق عرض الصور',
    previousPhoto: 'الصورة السابقة', nextPhoto: 'الصورة التالية',
    watchNotFound: 'هذه الساعة غير موجودة أو لم تعد معروضة.', buyOnWhatsApp: 'الشراء عبر واتساب',
    whatsappUnavailable: 'رقم واتساب المتجر غير متاح حاليًا. تواصل معنا من صفحة المتجر.',
    watchDelete: 'حذف نهائياً', deleteWatchConfirm: 'سيتم حذف الساعة وصورها غير المستخدمة نهائياً. لا يمكن التراجع عن هذا الإجراء. هل تريد المتابعة؟',
    watchDeleted: 'تم حذف الساعة نهائياً.', watchDeleteFailed: 'تعذر حذف الساعة. لم يتم حذفها.',
    watchDeletePartial: 'حُذفت الساعة، لكن تعذر حذف بعض صورها من التخزين.',
    retryPhotoCleanup: 'إعادة محاولة حذف الصور', photoCleanupRetried: 'تم تنظيف الصور المتبقية.',
    photoCleanupRetryFailed: 'تعذرت إعادة محاولة حذف الصور. حاول مرة أخرى.',
    sellFormTitle: 'احكيلنا عن ساعتك', sellFormSub: '',
    contactInfo: 'معلومات التواصل', watchInfo: 'معلومات الساعة', yourName: 'الاسم الكامل',
    whatsapp: 'رقم واتساب', brandLabel: 'الماركة', model: 'الموديل (اختياري)',
    submissionPhotos: 'صور الساعة (إجباري)', submissionPhotoHint: 'أضف من صورة واحدة إلى 5 صور لساعتك.',
    chooseSubmissionPhotos: 'اختيار الصور', submissionPhotoInvalid: 'اختر حتى 5 صور JPEG أو PNG أو WebP، بحد أقصى 5 MB للصورة.',
    submissionPhotoUploadFailed: 'تعذر رفع الصور. لم يتم إرسال الطلب. حاول مرة أخرى.',
    submissionPhotoRemove: 'إزالة الصورة', submissionPhotosLoading: 'جارٍ تحميل الصور...', submissionPhotosUnavailable: 'تعذر عرض صور هذا الطلب.',
    conditionLabel: 'حالة الساعة', working: 'الساعة شغّالة', box: 'معها العلبة والأوراق',
    expectedPrice: 'السعر المتوقع (JOD، اختياري)', description: 'تفاصيل إضافية',
    descriptionPlaceholder: 'احكيلنا عن حالة الساعة وأي تفاصيل مهمة...', consent: 'أوافق على التواصل معي بخصوص هذا الطلب.',
    send: 'إرسال الطلب', sending: 'جارٍ الإرسال...', photoUnavailable: 'رفع الصور غير متاح مؤقتًا',
    photoExplain: 'التخزين الدائم للصور غير مفعّل حاليًا. تقدر ترسل طلبك بدون صور، ونرجعلك إذا احتجنا تفاصيل إضافية.',
successTitle: 'تم إرسال طلبك بنجاح', successText: 'شكراً لتواصلك مع ساعات الصعيدي. سنقوم بمراجعة طلبك والتواصل معك عبر واتساب في أقرب وقت ممكن.',    successReference: 'رقم الطلب', privacy: 'الخصوصية', privacyTitle: 'خصوصيتك تهمّنا',
    privacyBody: 'نستخدم الاسم ورقم واتساب وتفاصيل الساعة التي ترسلها فقط لمراجعة طلبك والتواصل معك بخصوصه. لا نطلب إنشاء حساب لإرسال الاستفسار. لا ترفق معلومات شخصية غير ضرورية. يمكنك التواصل معنا لطلب تحديث بياناتك أو حذفها.',
    contactPrivacy: 'للاستفسارات حول بياناتك، تواصل معنا عبر واتساب أو إنستغرام.',
    loading: 'لحظة، بنحمّل المعلومات...', retry: 'حاول مرة ثانية', error: 'تعذّر تحميل المعلومات',
    admin: 'إدارة المتجر', signIn: 'تسجيل دخول الإدارة', adminNotice: 'هذه الصفحة مخصصة لفريق سايدي.',
    signInPrompt: 'سجّل الدخول باستخدام حساب إدارة سايدي للمتابعة.',
    checkingAdmin: 'جارٍ التحقق من صلاحية الوصول...',
    adminUnauthorized: 'هذا الحساب غير مصرح له بإدارة المتجر.',
    adminClerkConfigError: 'لم يتم إعداد تسجيل الدخول للإدارة على هذه الصفحة.',
    adminConfigError: 'لم يتم إعداد صلاحيات الإدارة على الخادم.',
    adminSessionError: 'تعذر التحقق من جلسة الدخول. سجّل الدخول مرة أخرى.',
    photoPickerLabel: 'صور الساعة',
    selectPhotos: 'اختيار الصور',
    photoLimitHint: 'حتى 8 صور بصيغة JPEG أو PNG أو WebP، بحد أقصى 5 MB للصورة.',
    photoInvalidError: 'اختر صور JPEG أو PNG أو WebP فقط، بحد أقصى 8 صور و5 MB للصورة.',
    photoSaveError: 'تعذر رفع الصور أو حفظ الساعة. لم يتم حفظ التغييرات.',
    photoSaveCleanupError: 'تعذر حفظ الساعة، كما تعذر تنظيف بعض الصور المرفوعة. تواصل مع مسؤول النظام.',
    photoCleanupWarning: 'تم حفظ الساعة، لكن تعذر حذف بعض الصور التي أزلتها.',
    removePhoto: 'إزالة الصورة',
    signOut: 'تسجيل الخروج',
    dashboard: 'نظرة عامة', inventory: 'الساعات', submissions: 'طلبات البيع', settings: 'إعدادات المتجر',
    addWatch: 'إضافة ساعة', editWatch: 'تعديل الساعة', deleteWatch: 'حذف نهائياً',
    noWatches: 'ما في ساعات مضافة لحد الآن', addFirst: 'أضف أول ساعة إلى متجرك، ويمكنك رفع صورها مباشرة من النموذج.',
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
    savedWatch: 'تم حفظ الساعة',
    cancel: 'إلغاء', noPhotoNote: 'رفع الصور غير متاح حاليًا. ستظهر الساعة بحالة صورة فارغة.',
    allStatuses: 'كل الحالات', statusNew: 'جديد', statusReview: 'قيد المراجعة',
    statusOffer: 'تم إرسال عرض', statusAccepted: 'مقبول', statusRejected: 'مرفوض', statusClosed: 'مغلق',
    workingYes: 'تعمل', workingNo: 'لا تعمل', boxYes: 'العلبة والأوراق متوفرة', boxNo: 'بدون علبة وأوراق',
  },
  en: {
    shop: 'SAIDI WATCHES', navWatches: 'Watches', navSell: 'Sell your watch', navHome: 'Home', contactUs: 'Contact us',
    location: 'Downtown Amman', heroEyebrow: "Jordan's first website specializing in premium pre-owned watches",
    heroTitle: 'Saidi Watches', heroSub: 'We buy and sell authentic watches with care. Explore what is available, or tell us about your watch.',
    regionalService: 'We buy watches across the Middle East and offer worldwide shipping.',
    regionalBuying: 'We buy watches from across the Middle East.',
    worldwideShipping: 'We offer worldwide shipping.',
    browse: 'Explore watches', sell: 'Offer your watch', current: 'Currently available',
    currentSub: 'Watches currently available from Saidi Watches', all: 'All watches', view: 'Explore the collection',
    emptyTitle: 'Your next watch will be here', emptyText: 'We are refreshing the collection. Get in touch or tell us what you are looking for.',
    inquire: 'Ask us on WhatsApp', trustTitle: 'A thoughtful choice, direct communication.',
    trust1: 'Selected with care', trust1sub: 'Clear details for every listed piece.',
    trust2: 'Buying & selling, simply', trust2sub: 'Start a direct conversation with our team.',
    trust3: 'In the heart of Amman', trust3sub: 'Downtown Amman — we welcome your visit.',
    sellTitle: 'A watch you no longer wear?', sellSub: 'Tell us about it. We will review the details and get back to you on WhatsApp.',
    sellCta: 'Offer your watch', footerText: 'Carefully selected watches. Conversations built on trust.',
    search: 'Search brand or model', brand: 'Brand', allBrands: 'All brands',
    condition: 'Condition', allConditions: 'All conditions', availability: 'Availability',
    sort: 'Sort by', newest: 'Newest', lowHigh: 'Price: low to high', highLow: 'Price: high to low',
    results: 'results', noResults: 'No watches match these filters', clear: 'Clear filters',
    back: 'Back to collection', backNavigation: 'Back', reference: 'Reference', status: 'Availability', price: 'Price',
    details: 'Watch details', contact: 'Ask about this watch', noImage: 'No image available',
    selectCurrency: 'Choose currency', approximateConversion: 'Approximate conversion',
    priceConversionNote: 'Converted price is approximate; the original price is in JOD',
    exchangeRatesLoading: 'Loading exchange rates', exchangeRatesUnavailable: 'Exchange rates unavailable; showing JOD prices',
    priceInJod: 'Original price',
    openPhotoViewer: 'View photo larger', choosePhoto: 'Choose a watch photo', closePhotoViewer: 'Close photo viewer',
    previousPhoto: 'Previous photo', nextPhoto: 'Next photo',
    watchNotFound: 'This watch could not be found or is no longer listed.', buyOnWhatsApp: 'Buy on WhatsApp',
    whatsappUnavailable: 'The store WhatsApp number is unavailable right now. Please contact us from the store page.',
    watchDelete: 'Delete Permanently', deleteWatchConfirm: 'This permanently deletes the watch and any photos that are not still in use. This cannot be undone. Continue?',
    watchDeleted: 'Watch deleted permanently.', watchDeleteFailed: 'Could not delete the watch. It was not removed.',
    watchDeletePartial: 'The watch was deleted, but some of its photos could not be removed from storage.',
    retryPhotoCleanup: 'Retry photo cleanup', photoCleanupRetried: 'Remaining photos were cleaned up.',
    photoCleanupRetryFailed: 'Photo cleanup could not be retried. Please try again.',
    sellFormTitle: 'Tell us about your watch', sellFormSub: '',
    contactInfo: 'Your contact details', watchInfo: 'Watch details', yourName: 'Full name',
    whatsapp: 'WhatsApp number', brandLabel: 'Brand', model: 'Model (optional)',
    submissionPhotos: 'Watch photos (Required)', submissionPhotoHint: 'Upload 1–5 photos of your watch.',
    chooseSubmissionPhotos: 'Choose photos', submissionPhotoInvalid: 'Choose up to 5 JPEG, PNG, or WebP photos, maximum 5 MB each.',
    submissionPhotoUploadFailed: 'Could not upload the photos. Your inquiry was not sent. Please try again.',
    submissionPhotoRemove: 'Remove photo', submissionPhotosLoading: 'Loading photos...', submissionPhotosUnavailable: 'Could not load photos for this inquiry.',
    conditionLabel: 'Condition', working: 'The watch is working', box: 'Box and papers included',
    expectedPrice: 'Expected price (JOD, optional)', description: 'Anything else to share',
    descriptionPlaceholder: 'Tell us about its condition and any details that may help...', consent: 'I agree to be contacted about this inquiry.',
    send: 'Send inquiry', sending: 'Sending...', photoUnavailable: 'Photo uploads temporarily unavailable',
    photoExplain: 'Persistent photo storage is not enabled yet. Send your inquiry without photos and we will follow up if we need more details.',
successTitle: 'Your request has been submitted successfully', successText: 'Thank you for contacting Saidi Watches. We will review your request and contact you via WhatsApp as soon as possible.',
    successReference: 'Inquiry reference', privacy: 'Privacy', privacyTitle: 'Your privacy matters',
    privacyBody: 'We use the name, WhatsApp number and watch details you provide only to review your inquiry and contact you about it. No account is needed to submit an inquiry. Please do not include unnecessary personal information. Contact us to request an update or deletion.',
    contactPrivacy: 'For questions about your information, contact us on WhatsApp or Instagram.',
    loading: 'Loading details...', retry: 'Try again', error: 'We could not load this information',
    admin: 'Store administration', signIn: 'Admin sign in', adminNotice: 'This area is for the Saidi team.',
    signInPrompt: 'Sign in with an authorized Saidi admin account to continue.',
    checkingAdmin: 'Checking admin access...',
    adminUnauthorized: 'This account is not authorized to manage the store.',
    adminClerkConfigError: 'Admin sign-in is not configured for this page.',
    adminConfigError: 'Admin access has not been configured on the server.',
    adminSessionError: 'Your sign-in session could not be verified. Please sign in again.',
    photoPickerLabel: 'Watch photos',
    selectPhotos: 'Choose photos',
    photoLimitHint: 'Up to 8 JPEG, PNG, or WebP photos, 5 MB maximum per photo.',
    photoInvalidError: 'Choose JPEG, PNG, or WebP images only, up to 8 photos and 5 MB each.',
    photoSaveError: 'Could not upload photos or save the watch. No changes were saved.',
    photoSaveCleanupError: 'Could not save the watch and some uploaded photos could not be cleaned up. Contact the system administrator.',
    photoCleanupWarning: 'The watch was saved, but some removed photos could not be deleted.',
    removePhoto: 'Remove photo',
    signOut: 'Sign out',
    dashboard: 'Overview', inventory: 'Watches', submissions: 'Sell inquiries', settings: 'Store settings',
    addWatch: 'Add a watch', editWatch: 'Edit watch', deleteWatch: 'Delete Permanently',
    noWatches: 'No watches added yet', addFirst: 'Add your first watch and upload its photos directly in the form.',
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
    savedWatch: 'Watch saved',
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
  const [lang, setLang] = useState<Lang>(readSavedLanguage);
  useEffect(() => {
    document.documentElement.lang = lang;
    document.documentElement.dir = lang === 'ar' ? 'rtl' : 'ltr';
    try {
      localStorage.setItem('saidi-language', lang);
    } catch (error) {
      console.warn('Unable to save the language preference.', error);
    }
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
    const pageUrl = `${window.location.origin}${window.location.pathname}`;
    const imageUrl = `${window.location.origin}${assetUrl('saidi-logo.jpg')}`;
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
  return <button data-testid="button-language" className="lang-switch" onClick={() => setLang(lang === 'ar' ? 'en' : 'ar')} aria-label={lang === 'ar' ? 'التبديل إلى الإنجليزية' : 'Switch to Arabic'}>{lang === 'ar' ? 'EN' : 'عربي'}</button>;
}
function Logo({ compact = false, logoUrl }: { compact?: boolean; logoUrl?: string | null }) {
  const [now, setNow] = useState(() => new Date());
  useEffect(() => {
    if (compact) return;
    const timer = window.setInterval(() => setNow(new Date()), 1000);
    return () => window.clearInterval(timer);
  }, [compact]);
  const hours = now.getHours() % 12;
  const minutes = now.getMinutes();
  const seconds = now.getSeconds();
  return <Link href="/" className={`brand-lockup ${compact ? 'compact' : ''}`} data-testid="link-home"><span className="brand-logo-mark"><img src={logoUrl || assetUrl('saidi-logo.jpg')} alt="Saidi Watches" />{!compact && <svg className="brand-live-watch" viewBox="0 0 42 42" role="img" aria-label={`Local time ${now.toLocaleTimeString()}`}>
    <title>{now.toLocaleTimeString()}</title>
    {Array.from({ length: 12 }, (_, index) => {
      const major = index % 3 === 0;
      return <line key={index} className={`brand-watch-tick${major ? ' major' : ''}`} x1="21" y1={major ? '3.5' : '5'} x2="21" y2="7.5" transform={`rotate(${index * 30} 21 21)`} />;
    })}
    <line className="brand-watch-hour" x1="21" y1="21" x2="21" y2="12" transform={`rotate(${hours * 30 + minutes * 0.5} 21 21)`} />
    <line className="brand-watch-minute" x1="21" y1="21" x2="21" y2="7.5" transform={`rotate(${minutes * 6 + seconds * 0.1} 21 21)`} />
    <line className="brand-watch-second" x1="21" y1="23" x2="21" y2="5.5" transform={`rotate(${seconds * 6} 21 21)`} />
    <circle className="brand-watch-pin" cx="21" cy="21" r="1.7" />
  </svg>}</span><span>SAIDI <i>WATCHES</i></span></Link>;
}
function BackButton({ lang, always = false, className = '' }: { lang: Lang; always?: boolean; className?: string }) {
  const [location, navigate] = useLocation();
  if (!always && location === '/') return null;
  const goBack = () => {
    if (window.history.length > 1) window.history.back();
    else navigate('/');
  };
  const Icon = lang === 'ar' ? ArrowRight : ArrowLeft;
  return <button type="button" className={`back-button ${className}`} onClick={goBack} aria-label={lang === 'ar' ? 'العودة إلى الصفحة السابقة أو الرئيسية' : 'Go back or return home'} data-testid="button-back">
    <Icon size={17} aria-hidden="true" /><span>{t[lang].backNavigation}</span>
  </button>;
}
function Shell({ children, lang, setLang }: { children: ReactNode; lang: Lang; setLang: (l: Lang) => void }) {
  const c = t[lang];
  const { currency, setCurrency, ratesAvailable, ratesLoading } = useCurrency();
  const [menu, setMenu] = useState(false);
  const [contactOpen, setContactOpen] = useState(false);
  const business = useGetBusinessSettings();
  const location = lang === 'ar' ? business.data?.locationAr || c.location : business.data?.locationEn || c.location;
  const configuredInstagram = business.data?.instagramUrl;
  const instagram = configuredInstagram ? safeExternalUrl(configuredInstagram) : defaultInstagramUrl;
  const phone = (business.data?.whatsappNumber || defaultWhatsappNumber).replace(/[^\d]/g, '') || defaultWhatsappNumber;
  return <div className="site-shell">
    <div className="topline"><span><MapPin size={13} />{location}</span><span>SAIDI WATCHES <b>·</b> AMMAN</span></div>
    <header className="site-header">
      <button className="mobile-menu" onClick={() => setMenu(!menu)} data-testid="button-menu" aria-label={lang === 'ar' ? 'فتح القائمة' : 'Open menu'} aria-expanded={menu} aria-controls="site-navigation">{menu ? <X /> : <Menu />}</button>
      <Logo logoUrl={business.data?.logoUrl} />
      <nav id="site-navigation" className={menu ? 'open' : ''}>
        <Link href="/" onClick={() => setMenu(false)} data-testid="link-home-nav">{c.navHome}</Link>
        <Link href="/watches" onClick={() => setMenu(false)} data-testid="link-watches">{c.navWatches}</Link>
        <Link href="/sell" className="nav-sell" onClick={() => setMenu(false)} data-testid="link-sell">{c.navSell}<ArrowUpRight size={15} /></Link>
        <div className="nav-contact">
          <button type="button" className="nav-contact-trigger" aria-expanded={contactOpen} aria-controls="nav-contact-options" onClick={() => setContactOpen(!contactOpen)} data-testid="button-header-contact">{c.contactUs}</button>
          {contactOpen && <div className="nav-contact-options" id="nav-contact-options">
            <a href={`https://wa.me/${phone}`} target="_blank" rel="noopener noreferrer" onClick={() => { setContactOpen(false); setMenu(false); }} data-testid="link-header-whatsapp"><MessageCircle size={16} />WhatsApp<ArrowUpRight size={14} /></a>
            {instagram && <a href={instagram} target="_blank" rel="noopener noreferrer" onClick={() => { setContactOpen(false); setMenu(false); }} data-testid="link-header-instagram"><Instagram size={16} />Instagram<ArrowUpRight size={14} /></a>}
          </div>}
        </div>
      </nav>
      <div className="header-preferences">
        <select className="currency-control" value={currency} onChange={(event) => setCurrency(event.target.value as CurrencyCode)} disabled={!ratesAvailable} aria-label={c.selectCurrency} title={!ratesAvailable ? (ratesLoading ? c.exchangeRatesLoading : c.exchangeRatesUnavailable) : c.approximateConversion} data-testid="select-currency">
          {currencyCodes.map((code) => <option key={code} value={code}>{code} · {currencyNames[lang][code]}</option>)}
        </select>
        <LanguageSwitch lang={lang} setLang={setLang} />
        {!ratesAvailable && <span className="currency-rate-status" role="status">{ratesLoading ? c.exchangeRatesLoading : c.exchangeRatesUnavailable}</span>}
      </div>
    </header>
    <div className="page-back-wrap"><BackButton lang={lang} /></div>
    {children}
    <footer className="site-footer">
      <div className="footer-main"><div><Logo compact /><p>{c.footerText}</p></div>
        <div className="footer-links"><Link href="/watches" data-testid="footer-watches">{c.navWatches}</Link><Link href="/sell" data-testid="footer-sell">{c.navSell}</Link><Link href="/privacy" data-testid="footer-privacy">{c.privacy}</Link></div>
        <div className="footer-location"><a className="footer-map-link" href="https://maps.app.goo.gl/zDuQ1gaKTbvuUYrRA" target="_blank" rel="noopener noreferrer" aria-label={lang === 'ar' ? 'افتح الموقع على خرائط Google' : 'Open location in Google Maps'} data-testid="link-footer-map"><MapPin size={15} />{location}</a>{instagram && <a href={instagram} target="_blank" rel="noopener noreferrer" data-testid="link-instagram"><Instagram size={16} /> Instagram <ArrowUpRight size={13} /></a>}<a href={`https://wa.me/${phone}`} target="_blank" rel="noopener noreferrer" data-testid="link-footer-whatsapp"><MessageCircle size={16} /> WhatsApp <ArrowUpRight size={13} /></a></div>
      </div>
      <div className="footer-bottom"><span>© {new Date().getFullYear()} SAIDI WATCHES</span><span>{c.location}</span></div>
    </footer>
  </div>;
}
function ImagePlaceholder({ small = false, lang }: { small?: boolean; lang: Lang }) {
  return <div className={`watch-empty ${small ? 'small' : ''}`} data-testid="empty-watch-image"><div className="empty-ring"><WatchIcon strokeWidth={1} /></div><span>{t[lang].noImage}</span></div>;
}
function LoadingState({ lang }: { lang: Lang }) {
  return <div className="loading-state" role="status" aria-live="polite" aria-label={t[lang].loading} data-testid="loading-state"><div className="skeleton sk-title" aria-hidden="true" /><div className="skeleton sk-line" aria-hidden="true" /><div className="skeleton sk-card" aria-hidden="true" /></div>;
}
function ErrorState({ lang, retry }: { lang: Lang; retry: () => void }) {
  return <div className="error-state" role="alert" data-testid="error-state"><CircleAlert aria-hidden="true" /><b>{t[lang].error}</b><button onClick={retry} className="button button-outline" data-testid="button-retry">{t[lang].retry}</button></div>;
}
function WatchCard({ watch, lang }: { watch: Watch; lang: Lang }) {
  const { formatPrice } = useCurrency();
  return <Link href={`/watches/${encodeURIComponent(watch.id)}`} className="watch-card" data-testid={`card-watch-${watch.id}`}>
    <div className="watch-card-image">{watch.imagePaths[0] ? <img src={watch.imagePaths[0]} alt={`${watch.brand}${watch.model ? ` ${watch.model}` : ''}`} width="720" height="720" loading="lazy" data-testid={`img-watch-${watch.id}`} /> : <ImagePlaceholder lang={lang} />}{watch.featured && <span className="featured-tag">{lang === 'ar' ? 'مختارة' : 'FEATURED'}</span>}</div>
    <div className="watch-card-info"><div><span className="watch-brand">{watch.brand}</span>{watch.model && <span className="watch-model latin"><bdi>{watch.model}</bdi></span>}</div>
      <span className="watch-card-price latin"><bdi>{formatPrice(watch.price, lang)}</bdi><ArrowUpRight size={17} /></span></div>
    <div className="watch-card-meta"><span>{conditionName(watch.condition, lang)}</span><span className={`availability-dot ${watch.availability.toLowerCase()}`}>{availabilityName(watch.availability, lang)}</span></div>
  </Link>;
}
function HomePage({ lang, setLang }: { lang: Lang; setLang: (l: Lang) => void }) {
  const c = t[lang]; const query = useGetWatchHighlights(); const business = useGetBusinessSettings();
  const featured = query.data?.featured || [];
  const phone = business.data?.whatsappNumber?.replace(/[^\d]/g, '') || defaultWhatsappNumber;
  const configuredInstagram = business.data?.instagramUrl;
  const instagramUrl = configuredInstagram ? safeExternalUrl(configuredInstagram) : defaultInstagramUrl;
  const location = lang === 'ar' ? business.data?.locationAr || c.location : business.data?.locationEn || c.location;
  const heroTitle = lang === 'ar' ? business.data?.headlineAr || 'الصعيدي للساعات' : business.data?.headlineEn || c.heroTitle;
  const heroSubtitle = lang === 'ar' ? business.data?.subtitleAr || 'بيع وشراء الساعات في قلب عمّان' : business.data?.subtitleEn || 'Buy and sell watches in the heart of Amman';
  const heroSupport = lang === 'ar' ? business.data?.supportTextAr || 'تصفح مجموعتنا من الساعات الجديدة والمستعملة، أو اعرض ساعتك للبيع واحصل على عرض سعر منا.' : business.data?.supportTextEn || c.heroSub;
  usePageMetadata(
    lang,
    lang === 'ar' ? 'الصعيدي للساعات | بيع وشراء الساعات في عمّان' : 'Saidi Watches | Buy and Sell Watches in Amman',
    lang === 'ar' ? 'تصفح ساعات جديدة ومستعملة من ساعات الصعيدي في وسط البلد، عمّان. اعرض ساعتك للبيع وتواصل معنا مباشرة.' : 'Browse new and pre-owned watches at Saidi Watches in Downtown Amman. Offer your watch for evaluation and contact our team directly.',
  );
  return <Shell lang={lang} setLang={setLang}>
    <main>
      <section className="hero">
        <div className="hero-copy reveal"><span className="eyebrow"><i />{c.heroEyebrow}</span><h1>{heroTitle.split('\n').map((line, i) => <span key={line}>{line}{i === 0 && heroTitle.includes('\n') && <br />}</span>)}</h1><p>{heroSubtitle}<br />{heroSupport}</p>
          <div className="hero-actions"><Link href="/watches" className="button button-dark" data-testid="button-browse">{c.browse}<ArrowLeft size={17} /></Link><Link href="/sell" className="text-link" data-testid="button-sell">{c.sell}<ArrowUpRight size={16} /></Link></div><p className="hero-region-note">{c.regionalService}</p>
          <div className="hero-footnote"><span className="gold-rule" />{location}</div>
        </div>
        <div className="hero-visual"><div className="hero-image" aria-hidden="true" style={{ backgroundImage: `linear-gradient(90deg, rgba(25,26,27,.24), rgba(17,18,19,.1)), url("${assetUrl('saidi-logo.jpg')}")` }} /><div className="hero-stamp"><span>SAIDI</span><i>WATCHES · AMMAN</i><div className="stamp-line" /><span>DOWNTOWN AMMAN</span></div><div className="hero-side-label">DOWNTOWN <b>·</b> AMMAN</div></div>
      </section>
      <section className="collection-section" id="collection" aria-labelledby="collection-heading">
        <div className="section-heading"><div><span className="eyebrow">{lang === 'ar' ? 'مختارات ساعات الصعيدي' : 'SAIDI SELECTION'}</span><h2 id="collection-heading">{lang === 'ar' ? 'الساعات المميزة' : 'Featured watches'}</h2></div><Link className="text-link" href="/watches" data-testid="link-all-watches">{c.all}<ArrowLeft size={16} /></Link></div>
        {query.isLoading ? <div className="skeleton-grid"><div className="skeleton sk-card" /><div className="skeleton sk-card" /></div>
          : query.isError ? <ErrorState lang={lang} retry={() => query.refetch()} />
          : featured.length ? <div className="watch-grid featured-watch-grid">{featured.slice(0, 4).map(w => <WatchCard key={w.id} watch={w} lang={lang} />)}</div>
          : <div className="empty-collection"><div className="empty-collection-mark"><WatchIcon strokeWidth={1} /></div><div><span className="eyebrow">{c.current}</span><h3>{c.emptyTitle}</h3><p>{c.emptyText}</p><Link className="button button-outline" href="/watches" data-testid="button-view-collection">{c.view}<ArrowLeft size={15} /></Link></div></div>}
        {featured.length > 0 && <div className="collection-bottom"><span>01 — {featured.length.toString().padStart(2, '0')}</span><Link href="/watches" className="button button-outline" data-testid="button-view-collection">{c.view}<ArrowLeft size={16} /></Link></div>}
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
          </div>
          <div>
            <div className="store-gallery">
              <figure className="store-photo">
                <img src={assetUrl('storefront.jpg')} alt={lang === 'ar' ? 'واجهة محل القصر المثالي للساعات في عمّان' : 'Entrance to Ideal Palace Watches in Amman'} loading="lazy" />
                <figcaption>{lang === 'ar' ? 'القصر المثالي للساعات · عمّان' : 'IDEAL PALACE WATCHES · AMMAN'}</figcaption>
              </figure>
              <figure className="store-photo">
                <img src={assetUrl('store-interior.jpg')} alt={lang === 'ar' ? 'من داخل محل القصر المثالي للساعات' : 'Inside Ideal Palace Watches'} loading="lazy" />
                <figcaption>{lang === 'ar' ? 'من داخل المتجر' : 'INSIDE THE STORE'}</figcaption>
              </figure>
            </div>
            <a className="store-gallery-credit" href="https://share.google/bLqxhLA3QI4Brstol" target="_blank" rel="noopener noreferrer">{lang === 'ar' ? 'عرض صور المتجر على Google Maps' : 'View store photos on Google Maps'}<ArrowUpRight size={14} /></a>
          </div>
        </div>
      </section>
    </main>
  </Shell>;
}
function WatchesPage({ lang, setLang }: { lang: Lang; setLang: (l: Lang) => void }) {
  const c = t[lang];

  usePageMetadata(
    lang,
    lang === 'ar'
      ? 'الساعات المتاحة في عمّان | ساعات الصعيدي'
      : 'Available Watches in Amman | Saidi Watches',
    lang === 'ar'
      ? 'اكتشف الساعات الجديدة والمستعملة المتاحة لدى ساعات الصعيدي في وسط البلد، عمّان.'
      : 'Browse new and pre-owned watches available from Saidi Watches in Downtown Amman.',
  );

  const [search, setSearch] = useState('');
  const [brand, setBrand] = useState('');
  const [condition, setCondition] = useState('');
  const [availability, setAvailability] = useState('');
  const [sort, setSort] = useState('newest');
  const [filtersOpen, setFiltersOpen] = useState(false);

  const activeFilters = [brand, condition, availability]
    .filter(Boolean).length;

  const params = useMemo(() => ({
    search: search || undefined,
    brand: brand || undefined,
    condition: condition
      ? condition as typeof WatchCondition[keyof typeof WatchCondition]
      : undefined,
    availability: availability
      ? availability as typeof WatchAvailability[keyof typeof WatchAvailability]
      : undefined,
    sort: sort as 'newest' | 'price_asc' | 'price_desc'
  }), [search, brand, condition, availability, sort]);

  const q = useGetWatches(params);
  const items = q.data?.items || [];
  const allWatches = useGetWatches({});

  const brands = [...new Set(
    (allWatches.data?.items || []).map(w => w.brand)
  )];

  function resetFilters() {
    setBrand('');
    setCondition('');
    setAvailability('');
  }

  return (
    <Shell lang={lang} setLang={setLang}>
      <main className="catalog-page compact-catalog">

        <div className="compact-catalog-heading">
          <h1>{c.all}</h1>
          <p>{c.worldwideShipping}</p>
        </div>

        <div className="compact-catalog-toolbar">

          <label className="search-field">
            <Search size={18} aria-hidden="true" />
            <input
              aria-label={c.search}
              data-testid="input-search-watches"
              value={search}
              onChange={e => setSearch(e.target.value)}
              placeholder={c.search}
            />
          </label>

          <DialogPrimitive.Root
            open={filtersOpen}
            onOpenChange={setFiltersOpen}
          >
            <DialogPrimitive.Trigger asChild>
              <button
                type="button"
                className="catalog-filter-button"
              >
                <SlidersHorizontal size={17} />
                {lang === 'ar' ? 'تصفية' : 'Filters'}

                {activeFilters > 0 && (
                  <span className="active-filter-count">
                    {activeFilters}
                  </span>
                )}
              </button>
            </DialogPrimitive.Trigger>

            <DialogPrimitive.Portal>
              <DialogPrimitive.Overlay
                className="catalog-filter-overlay"
              />

              <DialogPrimitive.Content
                className="catalog-filter-panel"
                dir={lang === 'ar' ? 'rtl' : 'ltr'}
                aria-describedby={undefined}
              >
                <div className="catalog-filter-header">
                  <DialogPrimitive.Title>
                    {lang === 'ar'
                      ? 'تصفية الساعات'
                      : 'Filter watches'}
                  </DialogPrimitive.Title>

                  <DialogPrimitive.Close
                    className="catalog-filter-close"
                    aria-label={lang === 'ar' ? 'إغلاق' : 'Close'}
                  >
                    <X size={22} />
                  </DialogPrimitive.Close>
                </div>

                <div className="catalog-filter-options">

                  <label>
                    {c.brand}
                    <select
                      value={brand}
                      onChange={e => setBrand(e.target.value)}
                      data-testid="select-brand-filter"
                    >
                      <option value="">{c.allBrands}</option>
                      {brands.map(b => (
                        <option key={b} value={b}>{b}</option>
                      ))}
                    </select>
                  </label>

                  <label>
                    {c.condition}
                    <select
                      value={condition}
                      onChange={e => setCondition(e.target.value)}
                      data-testid="select-condition-filter"
                    >
                      <option value="">{c.allConditions}</option>
                      {Object.values(WatchCondition).map(v => (
                        <option key={v} value={v}>
                          {conditionName(v, lang)}
                        </option>
                      ))}
                    </select>
                  </label>

                  <label>
                    {c.availability}
                    <select
                      value={availability}
                      onChange={e => setAvailability(e.target.value)}
                      data-testid="select-availability-filter"
                    >
                      <option value="">
                        {lang === 'ar' ? 'الكل' : 'All'}
                      </option>
                      {Object.values(WatchAvailability).map(v => (
                        <option key={v} value={v}>
                          {availabilityName(v, lang)}
                        </option>
                      ))}
                    </select>
                  </label>

                </div>

                <div className="catalog-filter-actions">
                  <button
                    type="button"
                    className="catalog-reset-button"
                    onClick={resetFilters}
                  >
                    {lang === 'ar' ? 'إعادة ضبط' : 'Reset'}
                  </button>

                  <DialogPrimitive.Close asChild>
                    <button
                      type="button"
                      className="catalog-show-button"
                    >
                      {lang === 'ar'
                        ? 'عرض الساعات'
                        : 'Show watches'}
                    </button>
                  </DialogPrimitive.Close>
                </div>

              </DialogPrimitive.Content>
            </DialogPrimitive.Portal>
          </DialogPrimitive.Root>

        </div>

        <div className="compact-catalog-results">
          <span>{q.data?.total ?? 0} {c.results}</span>

          <select
            aria-label={c.sort}
            data-testid="select-sort"
            value={sort}
            onChange={e => setSort(e.target.value)}
          >
            <option value="newest">{c.newest}</option>
            <option value="price_asc">{c.lowHigh}</option>
            <option value="price_desc">{c.highLow}</option>
          </select>
        </div>

        {q.isLoading ? (
          <div className="skeleton-grid">
            {[0, 1, 2].map(x => (
              <div className="skeleton sk-card" key={x} />
            ))}
          </div>
        ) : q.isError ? (
          <ErrorState lang={lang} retry={() => q.refetch()} />
        ) : items.length ? (
          <div className="watch-grid catalog-grid">
            {items.map(w => (
              <WatchCard key={w.id} watch={w} lang={lang} />
            ))}
          </div>
        ) : (
          <div className="catalog-empty">
            <ImageOff />
            <h2>{c.noResults}</h2>
            <button
              className="text-link"
              onClick={() => {
                setSearch('');
                resetFilters();
                setSort('newest');
              }}
              data-testid="button-clear-filters"
            >
              {c.clear}
              <ArrowUpRight size={15} />
            </button>
          </div>
        )}

      </main>
    </Shell>
  );
}
function photoCountLabel(lang: Lang, current: number, total: number) {
  return lang === 'ar' ? `الصورة ${current} من ${total}` : `Photo ${current} of ${total}`;
}
function WatchPhotoGallery({ imagePaths, brand, model, lang }: { imagePaths: string[]; brand: string; model: string | null | undefined; lang: Lang }) {
  const c = t[lang];
  const [selectedIndex, setSelectedIndex] = useState(0);
  const [viewerOpen, setViewerOpen] = useState(false);
  const imageLabel = `${brand}${model ? ` ${model}` : ''} ${lang === 'ar' ? 'صورة' : 'photo'}`;
  const selectedPhoto = imagePaths[selectedIndex];
  const movePhoto = (direction: -1 | 1) => {
    setSelectedIndex((index) => (index + direction + imagePaths.length) % imagePaths.length);
  };

  useEffect(() => {
    if (!viewerOpen) return;
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        event.preventDefault();
        setViewerOpen(false);
      } else if (imagePaths.length > 1 && event.key === 'ArrowLeft') {
        event.preventDefault();
        movePhoto(lang === 'ar' ? 1 : -1);
      } else if (imagePaths.length > 1 && event.key === 'ArrowRight') {
        event.preventDefault();
        movePhoto(lang === 'ar' ? -1 : 1);
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [viewerOpen, imagePaths.length, lang]);

  const PreviousIcon = lang === 'ar' ? ChevronRight : ChevronLeft;
  const NextIcon = lang === 'ar' ? ChevronLeft : ChevronRight;
  return <section className="detail-gallery" aria-label={c.choosePhoto} data-testid="watch-photo-gallery">
    <button className="detail-gallery-main" type="button" onClick={() => setViewerOpen(true)} aria-label={c.openPhotoViewer} data-testid="button-open-photo-viewer">
      <img src={selectedPhoto} alt={`${imageLabel} ${selectedIndex + 1}`} width="1200" height="1500" loading="eager" />
      <span className="detail-zoom-hint"><ZoomIn size={16} aria-hidden="true" />{c.openPhotoViewer}</span>
      {imagePaths.length > 1 && <span className="detail-photo-count">{photoCountLabel(lang, selectedIndex + 1, imagePaths.length)}</span>}
    </button>
    {imagePaths.length > 1 && <div className="detail-gallery-thumbnails" role="group" aria-label={c.choosePhoto}>
      {imagePaths.map((path, index) => <button
        key={`${path}-${index}`}
        type="button"
        className={`detail-gallery-thumbnail${selectedIndex === index ? ' selected' : ''}`}
        onClick={() => setSelectedIndex(index)}
        aria-label={`${imageLabel} ${index + 1}`}
        aria-pressed={selectedIndex === index}
        data-testid={`button-watch-photo-${index}`}
      >
        <img src={path} alt="" width="96" height="96" loading="lazy" />
      </button>)}
    </div>}
    <DialogPrimitive.Root open={viewerOpen} onOpenChange={setViewerOpen}>
      <DialogPrimitive.Portal>
        <DialogPrimitive.Overlay className="photo-viewer-overlay" />
        <DialogPrimitive.Content className="photo-viewer-content" aria-describedby={undefined} onEscapeKeyDown={() => setViewerOpen(false)} data-testid="photo-viewer">
          <DialogPrimitive.Title className="photo-viewer-title">{`${imageLabel} ${selectedIndex + 1}`}</DialogPrimitive.Title>
          <DialogPrimitive.Close className="photo-viewer-close" aria-label={c.closePhotoViewer}><X size={22} aria-hidden="true" /></DialogPrimitive.Close>
          <div className="photo-viewer-stage">
            <img src={selectedPhoto} alt={`${imageLabel} ${selectedIndex + 1}`} />
            {imagePaths.length > 1 && <>
              <button type="button" className="photo-viewer-nav previous" onClick={() => movePhoto(lang === 'ar' ? 1 : -1)} aria-label={c.previousPhoto} data-testid="button-photo-previous"><PreviousIcon size={24} aria-hidden="true" /></button>
              <button type="button" className="photo-viewer-nav next" onClick={() => movePhoto(lang === 'ar' ? -1 : 1)} aria-label={c.nextPhoto} data-testid="button-photo-next"><NextIcon size={24} aria-hidden="true" /></button>
            </>}
          </div>
          <div className="photo-viewer-footer">
            <span>{photoCountLabel(lang, selectedIndex + 1, imagePaths.length)}</span>
            {imagePaths.length > 1 && <div className="photo-viewer-thumbnails" role="group" aria-label={c.choosePhoto}>
              {imagePaths.map((path, index) => <button
                key={`${path}-${index}`}
                type="button"
                className={`photo-viewer-thumbnail${selectedIndex === index ? ' selected' : ''}`}
                onClick={() => setSelectedIndex(index)}
                aria-label={`${imageLabel} ${index + 1}`}
                aria-pressed={selectedIndex === index}
              ><img src={path} alt="" width="56" height="56" /></button>)}
            </div>}
          </div>
        </DialogPrimitive.Content>
      </DialogPrimitive.Portal>
    </DialogPrimitive.Root>
  </section>;
}
function WatchDetailPage({ id, lang, setLang }: { id: string; lang: Lang; setLang: (l: Lang) => void }) {
  const { currency, formatPrice, ratesAvailable } = useCurrency();
  const c = t[lang]; const q = useGetWatch(id, { query: { queryKey: getGetWatchQueryKey(id), retry: (failureCount, error) => ![400, 404].includes(getHttpStatus(error) ?? 0) && failureCount < 2 } });
  const business = useGetBusinessSettings();
  const watch = q.data;
  usePageMetadata(
    lang,
    watch
      ? `${watch.brand}${watch.model ? ` ${watch.model}` : ''} | ${lang === 'ar' ? 'ساعات الصعيدي' : 'Saidi Watches'}`
      : `${c.details} | ${lang === 'ar' ? 'ساعات الصعيدي' : 'Saidi Watches'}`,
    watch?.description ?? c.watchNotFound,
  );
  if (q.isLoading) return <Shell lang={lang} setLang={setLang}><LoadingState lang={lang} /></Shell>;
  if ([400, 404].includes(getHttpStatus(q.error) ?? 0) || (!q.isError && !q.data)) {
    return <Shell lang={lang} setLang={setLang}><main className="catalog-page watch-not-found" role="status" data-testid="watch-not-found">
      <ImagePlaceholder lang={lang} />
      <h1>{c.watchNotFound}</h1>
      <Link href="/watches" className="button button-outline" data-testid="link-back-to-watches">{c.back}<ArrowLeft size={16} /></Link>
    </main></Shell>;
  }
  if (q.isError || !q.data) return <Shell lang={lang} setLang={setLang}><main className="catalog-page"><ErrorState lang={lang} retry={() => q.refetch()} /></main></Shell>;
  const w = q.data;
  const whatsappNumber = business.data?.whatsappNumber?.replace(/[^\d]/g, '') || '';
  const whatsappMessage = [
    lang === 'ar' ? `مرحباً، أنا مهتم بهذه الساعة: ${w.brand}${w.model ? ` ${w.model}` : ''}` : `Hello, I'm interested in this watch: ${w.brand}${w.model ? ` ${w.model}` : ''}`,
    w.referenceNumber ? `${c.reference}: ${w.referenceNumber}` : '',
    `${c.price}: ${money(w.price, lang)} JOD`,
    ratesAvailable && currency !== 'JOD' ? `${c.approximateConversion}: ${formatPrice(w.price, lang)}` : '',
  ].filter(Boolean).join('\n');
  return <Shell lang={lang} setLang={setLang}><main className="detail-page"><div className="detail-layout">
    <div className="detail-image">{w.imagePaths.length ? <WatchPhotoGallery imagePaths={w.imagePaths} brand={w.brand} model={w.model} lang={lang} /> : <ImagePlaceholder lang={lang} />}</div><div className="detail-copy"><span className="eyebrow">{w.brand}</span><h1>{w.model ? <bdi className="latin">{w.model}</bdi> : w.brand}</h1>
      <div className="detail-price latin"><bdi>{formatPrice(w.price, lang)}</bdi>{ratesAvailable && currency !== 'JOD' && <small>{c.priceConversionNote} · {money(w.price, lang)} JOD</small>}</div>{w.description?.trim() && (
  <p className="detail-description">{w.description}</p>
)}
      <div className="detail-specs"><div><span>{c.condition}</span><b>{conditionName(w.condition, lang)}</b></div><div><span>{c.availability}</span><b>{availabilityName(w.availability, lang)}</b></div>{w.referenceNumber && <div><span>{c.reference}</span><bdi className="latin">{w.referenceNumber}</bdi></div>}</div>
      {whatsappNumber ? <a className="button button-dark full-button" href={`https://wa.me/${whatsappNumber}?text=${encodeURIComponent(whatsappMessage)}`} target="_blank" rel="noopener noreferrer" data-testid="button-inquire-watch">{c.buyOnWhatsApp}<ArrowUpRight size={17} /></a>
        : <p className="whatsapp-unavailable" role="status" data-testid="whatsapp-unavailable">{c.whatsappUnavailable}</p>}
    </div></div></main></Shell>;
}
type PendingSubmissionPhoto = { file: File; previewUrl: string };
const maxSubmissionPhotoCount = 5;
const maxSubmissionPhotoBytes = 20 * 1024 * 1024;
const allowedSubmissionPhotoTypes = new Set([
  'image/jpeg',
  'image/png',
  'image/webp',
  'image/heic',
  'image/heif'
]);
async function compressPhotoForUpload(file: File): Promise<File> {
  const imageUrl = URL.createObjectURL(file);

  try {
    const image = await new Promise<HTMLImageElement>(
      (resolve, reject) => {
        const img = new Image();

        img.onload = () => resolve(img);
        img.onerror = () =>
          reject(new Error('Unable to read the photo.'));

        img.src = imageUrl;
      }
    );

    const maxDimension = 2000;
    const maxBytes = 1.75 * 1024 * 1024;

    const scale = Math.min(
      1,
      maxDimension /
        Math.max(image.naturalWidth, image.naturalHeight)
    );

    const canvas = document.createElement('canvas');

    canvas.width = Math.max(
      1,
      Math.round(image.naturalWidth * scale)
    );

    canvas.height = Math.max(
      1,
      Math.round(image.naturalHeight * scale)
    );

    const ctx = canvas.getContext('2d');

    if (!ctx) {
      throw new Error('Unable to process the photo.');
    }

    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, canvas.width, canvas.height);

    ctx.drawImage(
      image,
      0,
      0,
      canvas.width,
      canvas.height
    );

    for (const quality of [0.92, 0.85, 0.75, 0.65, 0.5]) {
      const blob = await new Promise<Blob | null>(
        (resolve) => {
          canvas.toBlob(resolve, 'image/jpeg', quality);
        }
      );

      if (
        blob &&
        blob.type === 'image/jpeg' &&
        blob.size <= maxBytes
      ) {
        return new File(
          [blob],
          file.name.replace(/\.[^.]+$/, '') + '.jpg',
          { type: 'image/jpeg' }
        );
      }
    }

    throw new Error(
      'Unable to compress the photo. Please select a smaller image.'
    );
  } finally {
    URL.revokeObjectURL(imageUrl);
  }
}
async function uploadSubmissionPhotos(
  files: File[],
  website: string
): Promise<string[]> {
  const imagePaths: string[] = [];

  for (let i = 0; i < files.length; i += 2) {
    const batch = files.slice(i, i + 2);
    const formData = new FormData();

    formData.append('website', website);

    for (const file of batch) {
      const compressed = await compressPhotoForUpload(file);
      formData.append('photos', compressed);
    }

    const response = await fetch('/api/watch-submission-photos', {
      method: 'POST',
      credentials: 'same-origin',
      body: formData,
    });

    if (!response.ok) {
      throw new Error(await readApiError(response));
    }

    const result: unknown = await response.json();

    if (
      typeof result !== 'object'
      || result === null
      || !('imagePaths' in result)
      || !Array.isArray(result.imagePaths)
      || result.imagePaths.length !== batch.length
      || !result.imagePaths.every((path: unknown) =>
        typeof path === 'string'
        && /^pending\/\d{4}\/\d{2}\/\d{2}\/[0-9a-f-]{36}\.webp$/.test(path),
      )
    ) {
      throw new Error('Photo upload returned invalid references.');
    }

    imagePaths.push(...result.imagePaths);
  }

  return imagePaths;
}
function SellPage({ lang, setLang }: { lang: Lang; setLang: (l: Lang) => void }) {
  const { currency } = useCurrency();
  const c = t[lang]; const mutation = useCreateWatchSubmission(); const [receipt, setReceipt] = useState<string | null>(null); const [error, setError] = useState('');
  const [photos, setPhotos] = useState<PendingSubmissionPhoto[]>([]);
  const [uploadingPhotos, setUploadingPhotos] = useState(false);
  const submissionInProgress = useRef(false);
  const previewUrls = useRef(new Set<string>());
  usePageMetadata(lang, lang === 'ar' ? `${c.sellFormTitle} | ساعات الصعيدي` : `${c.sellFormTitle} | Saidi Watches`, c.regionalBuying);
  useEffect(() => () => {
    previewUrls.current.forEach((url) => URL.revokeObjectURL(url));
    previewUrls.current.clear();
  }, []);
  function chooseSubmissionPhotos(event: ChangeEvent<HTMLInputElement>) {
    const selected = Array.from(event.target.files ?? []);
    event.target.value = '';
    if (!selected.length) return;
    if (photos.length + selected.length > maxSubmissionPhotoCount
      || selected.some((file) => !allowedSubmissionPhotoTypes.has(file.type) || file.size === 0 || file.size > maxSubmissionPhotoBytes)) {
      setError(c.submissionPhotoInvalid);
      return;
    }
    setError('');
    setPhotos((current) => [...current, ...selected.map((file) => {
      const previewUrl = URL.createObjectURL(file);
      previewUrls.current.add(previewUrl);
      return { file, previewUrl };
    })]);
  }
  function removeSubmissionPhoto(previewUrl: string) {
    URL.revokeObjectURL(previewUrl);
    previewUrls.current.delete(previewUrl);
    setPhotos((current) => current.filter((photo) => photo.previewUrl !== previewUrl));
  }
  async function submit(e: FormEvent<HTMLFormElement>) {
  e.preventDefault();
  if (submissionInProgress.current) return;
  setError('');

  if (photos.length === 0) {
    setError(
      lang === 'ar'
        ? 'يرجى إضافة صورة واحدة على الأقل للساعة.'
        : 'Please upload at least one watch photo.'
    );
    return;
  }

  const f = new FormData(e.currentTarget);
    const website = String(f.get('website') || '');
    submissionInProgress.current = true;
    setUploadingPhotos(true);
    try {
      let imagePaths: string[] = [];
      if (photos.length) {
        try {
          imagePaths = await uploadSubmissionPhotos(photos.map(({ file }) => file), website);
        } catch (uploadError) {
          console.error('Unable to upload customer submission photos.', uploadError);
          setError(c.submissionPhotoUploadFailed);
          return;
        }
      }
      try {
        const result = await mutation.mutateAsync({ data: {
          fullName: String(f.get('fullName')), whatsapp: String(f.get('countryCode')) +
          String(f.get('whatsapp')).replace(/^0+/, ''), brand: String(f.get('brand')),
          model: String(f.get('model') || '') || null, condition: String(f.get('condition')) as typeof WatchCondition[keyof typeof WatchCondition],
          working: f.get('working') === 'on', hasBoxAndPapers: f.get('box') === 'on',
          expectedPrice: f.get('expectedPrice') ? Number(f.get('expectedPrice')) : null,
expectedCurrency: currency,
watchLocation: String(f.get('watchLocation')) as WatchLocation,
description: String(f.get('description') ?? ''),
          imagePaths, consent: true, website,
        } });
        setReceipt(result.reference);
        previewUrls.current.forEach((url) => URL.revokeObjectURL(url));
        previewUrls.current.clear();
        setPhotos([]);
      } catch (submissionError) {
        console.error('Unable to submit the customer watch inquiry.', submissionError);
        setError(c.error);
      }
    } finally {
      submissionInProgress.current = false;
      setUploadingPhotos(false);
    }
  }
  return <Shell lang={lang} setLang={setLang}><main className="sell-page"><div className="sell-heading"><span className="eyebrow">{lang === 'ar' ? 'بيع مع الصعيدي · عمّان' : 'SELL WITH SAIDI · AMMAN'}</span><h1>{c.sellFormTitle}</h1>{c.sellFormSub && <p>{c.sellFormSub}</p>}<p className="regional-service-note">{c.regionalBuying}</p></div>
    {receipt ? <div className="success-panel" role="status" aria-live="polite" data-testid="submission-success"><CheckCircle2 size={38} /><span className="eyebrow">{c.successTitle}</span><p>{c.successText}</p><Link href="/" className="button button-dark" data-testid="link-success-home">{c.back}<ArrowLeft size={16} /></Link></div>
      : <form className="sell-form" onSubmit={submit} data-testid="form-sell-watch">
      <div className="submission-honeypot" aria-hidden="true"><label>Website<input name="website" type="text" tabIndex={-1} autoComplete="off" /></label></div>
      <label>
  {c.yourName}
  <input
    required
    name="fullName"
    minLength={2}
    maxLength={150}
    data-testid="input-full-name"
  />
</label>

<div className="form-grid">
<label>
  {c.whatsapp}

  <div style={{ display: "flex", gap: "8px" }} dir="ltr">

    <select
      name="countryCode"
      defaultValue="+962"
      style={{ width: "110px", flexShrink: 0 }}
    >
      <option value="+962">🇯🇴 +962</option>
      <option value="+966">🇸🇦 +966</option>
      <option value="+971">🇦🇪 +971</option>
      <option value="+1">🇺🇸 +1</option>
      <option value="+965">🇰🇼 +965</option>
      <option value="+974">🇶🇦 +974</option>
      <option value="+973">🇧🇭 +973</option>
      <option value="+968">🇴🇲 +968</option>
      <option value="+20">🇪🇬 +20</option>
      <option value="+964">🇮🇶 +964</option>
      <option value="+961">🇱🇧 +961</option>
      <option value="+970">🇵🇸 +970</option>
      <option value="+963">🇸🇾 +963</option>
      <option value="+967">🇾🇪 +967</option>
      <option value="+90">🇹🇷 +90</option>
      <option value="+98">🇮🇷 +98</option>
    </select>

    <input
      required
      name="whatsapp"
      type="tel"
      inputMode="numeric"
      pattern="[0-9]{6,14}"
      minLength={6}
      maxLength={14}
      placeholder="7XXXXXXXX"
      style={{ flex: 1, minWidth: 0 }}
      onInput={(e) => {
        e.currentTarget.value =
          e.currentTarget.value.replace(/[^0-9]/g, "");
      }}
      data-testid="input-whatsapp"
    />

  </div>
</label>

<label>
  {lang === 'ar' ? 'موقع الساعة' : 'Watch location'}
  <select
    name="watchLocation"
    required
    defaultValue=""
    data-testid="select-watch-location"
  >
    <option value="" disabled>
      {lang === 'ar' ? 'اختر الدولة' : 'Select country'}
    </option>

    {watchCountries.map(country => (
      <option key={country.en} value={country.en}>
        {country[lang]}
      </option>
    ))}
  </select>
</label>
</div>

<fieldset><legend>{c.watchInfo}</legend><div className="form-grid"><label>{c.brandLabel}<input required name="brand" maxLength={100} data-testid="input-watch-brand" /></label><label>{c.model}<input name="model" maxLength={120} data-testid="input-watch-model" /></label><label>{c.conditionLabel}<select name="condition" defaultValue="Good" data-testid="select-watch-condition">{Object.values(WatchCondition).map(v => <option key={v} value={v}>{conditionName(v, lang)}</option>)}</select></label><label>
  {lang === 'ar' ? 'السعر المتوقع' : 'Expected price'} ({currency})
  <input
    name="expectedPrice"
    type="number"
    min="0"
    step="0.01"
    data-testid="input-expected-price"
  />
</label></div>
        <div className="check-row"><label className="check-label"><input type="checkbox" name="working" defaultChecked data-testid="input-working" />{c.working}</label><label className="check-label"><input type="checkbox" name="box" data-testid="input-box-papers" />{c.box}</label></div>
        <label>{c.description}<textarea name="description" maxLength={5000} rows={5} placeholder={c.descriptionPlaceholder} data-testid="input-watch-description" /></label>
        <div className="submission-photo-picker">
          <label className="submission-photo-label">{c.submissionPhotos}<span>{c.submissionPhotoHint}</span>
            <input type="file" accept="image/jpeg,image/png,image/webp,image/heic,image/heif,.heic,.heif" multiple onChange={chooseSubmissionPhotos} disabled={uploadingPhotos || mutation.isPending} data-testid="input-submission-photos" />
          </label>
          {photos.length > 0 && <div className="submission-photo-previews">
            {photos.map((photo, index) => <div className="submission-photo-preview" key={photo.previewUrl}>
              <img src={photo.previewUrl} alt={`${c.submissionPhotos} ${index + 1}`} />
              <button type="button" className="watch-photo-remove" onClick={() => removeSubmissionPhoto(photo.previewUrl)} aria-label={`${c.submissionPhotoRemove} ${index + 1}`} disabled={uploadingPhotos || mutation.isPending} data-testid={`button-remove-submission-photo-${index}`}><X size={15} /></button>
            </div>)}
          </div>}
        </div>
      </fieldset>
      <label className="check-label consent"><input required type="checkbox" data-testid="input-consent" />{c.consent} <Link href="/privacy" data-testid="link-privacy-consent">{c.privacy}</Link></label>
      {error && <div className="inline-error" role="alert" data-testid="status-submit-error">{error}</div>}
      <button className="button button-dark submit-button" type="submit" disabled={uploadingPhotos || mutation.isPending} data-testid="button-submit-inquiry">{uploadingPhotos || mutation.isPending ? c.sending : c.send}<ArrowLeft size={16} /></button>
    </form>}
  </main></Shell>;
}
function PrivacyPage({ lang, setLang }: { lang: Lang; setLang: (l: Lang) => void }) {
  const c = t[lang];
  usePageMetadata(lang, `${c.privacyTitle} | SAIDI WATCHES`, c.privacyBody);
  return <Shell lang={lang} setLang={setLang}><main className="privacy-page"><span className="eyebrow">SAIDI WATCHES / PRIVACY</span><h1>{c.privacyTitle}</h1><p>{c.privacyBody}</p><p>{c.contactPrivacy}</p><Link href="/sell" className="button button-outline" data-testid="link-privacy-sell">{c.sellCta}<ArrowLeft size={16} /></Link></main></Shell>;
}
type PendingWatchPhoto = { file: File; previewUrl: string };
const maxAdminPhotoCount = 8;
const maxAdminPhotoBytes = 20 * 1024 * 1024;
const allowedAdminPhotoTypes = new Set([
  'image/jpeg',
  'image/png',
  'image/webp',
  'image/heic',
  'image/heif'
]);

function isManagedPhotoUrl(value: string): boolean {
  try {
    const url = new URL(value);
    return /^\/storage\/v1\/object\/public\/watch-photos\/watches\/[0-9a-f-]{36}\.webp$/.test(url.pathname)
      && !url.search
      && !url.hash;
  } catch {
    return false;
  }
}

async function readApiError(response: Response): Promise<string> {
  try {
    const body: unknown = await response.json();
    if (typeof body === 'object' && body !== null && 'error' in body && typeof body.error === 'string') {
      return body.error;
    }
  } catch (error) {
    console.warn('Unable to read the API error response.', error);
  }
  return `Request failed with status ${response.status}.`;
}

async function uploadWatchPhotos(files: File[]): Promise<string[]> {
  const imagePaths: string[] = [];

  try {
    for (let i = 0; i < files.length; i += 2) {
      const batch = files.slice(i, i + 2);
      const formData = new FormData();

      for (const file of batch) {
        const compressed = await compressPhotoForUpload(file);
        formData.append('photos', compressed);
      }

      const response = await fetch('/api/admin/watch-photos', {
        method: 'POST',
        credentials: 'same-origin',
        body: formData,
      });

      if (!response.ok) {
        throw new Error(await readApiError(response));
      }

      const result: unknown = await response.json();

      if (
        typeof result !== 'object'
        || result === null
        || !('imagePaths' in result)
        || !Array.isArray(result.imagePaths)
        || result.imagePaths.length !== batch.length
        || !result.imagePaths.every(
          (path: unknown) => typeof path === 'string'
        )
      ) {
        throw new Error('The photo upload response was invalid.');
      }

      imagePaths.push(...result.imagePaths);
    }

    return imagePaths;

  } catch (error) {
    if (imagePaths.length > 0) {
      try {
        await deleteUnusedWatchPhotos(imagePaths);
      } catch (cleanupError) {
        console.error(
          'Unable to clean up partially uploaded photos.',
          cleanupError
        );
      }
    }

    throw error;
  }
}async function deleteUnusedWatchPhotos(imagePaths: string[]): Promise<void> {
  const response = await fetch('/api/admin/watch-photos', {
    method: 'DELETE',
    credentials: 'same-origin',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ imagePaths }),
  });
  if (!response.ok) throw new Error(await readApiError(response));
}

function WatchEditor({ watch, close, lang }: { watch?: Watch; close: (notice?: string) => void; lang: Lang }) {
  const c = t[lang]; const qc = useQueryClient(); const create = useCreateWatch(); const update = useUpdateWatch();
  const [existingPhotos, setExistingPhotos] = useState(watch?.imagePaths ?? []);
  const [pendingPhotos, setPendingPhotos] = useState<PendingWatchPhoto[]>([]);
  const [photoError, setPhotoError] = useState('');
  const [saving, setSaving] = useState(false);
  const previewUrls = useRef(new Set<string>());
  useEffect(() => () => {
    for (const url of previewUrls.current) URL.revokeObjectURL(url);
  }, []);

  function choosePhotos(event: ChangeEvent<HTMLInputElement>) {
    const files = Array.from(event.currentTarget.files ?? []);
    event.currentTarget.value = '';
    if (existingPhotos.length + pendingPhotos.length + files.length > maxAdminPhotoCount
      || files.some(file => !allowedAdminPhotoTypes.has(file.type) || file.size > maxAdminPhotoBytes || file.size === 0)) {
      setPhotoError(c.photoInvalidError);
      return;
    }
    const additions = files.map(file => {
      const previewUrl = URL.createObjectURL(file);
      previewUrls.current.add(previewUrl);
      return { file, previewUrl };
    });
    setPhotoError('');
    setPendingPhotos(current => [...current, ...additions]);
  }

  function removePendingPhoto(previewUrl: string) {
    URL.revokeObjectURL(previewUrl);
    previewUrls.current.delete(previewUrl);
    setPendingPhotos(current => current.filter(photo => photo.previewUrl !== previewUrl));
  }

  async function save(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setPhotoError('');
    setSaving(true);
    const f = new FormData(e.currentTarget);
    let uploadedPhotos: string[] = [];

    try {
      if (pendingPhotos.length) {
        uploadedPhotos = await uploadWatchPhotos(pendingPhotos.map(photo => photo.file));
      }
      const data: WatchInput = {
        brand: String(f.get('brand')), model: String(f.get('model') || '') || null, referenceNumber: String(f.get('referenceNumber') || '') || null,
        price: Number(f.get('price')), originalPrice: f.get('originalPrice') ? Number(f.get('originalPrice')) : null,
        description: String(f.get('description') ?? '').trim(), condition: String(f.get('condition')) as typeof WatchCondition[keyof typeof WatchCondition],
        availability: String(f.get('availability')) as typeof WatchAvailability[keyof typeof WatchAvailability],
        imagePaths: [...existingPhotos, ...uploadedPhotos], featured: f.get('featured') === 'on',
      };

      if (watch) await update.mutateAsync({ id: watch.id, data });
      else await create.mutateAsync({ data });

      qc.invalidateQueries({ queryKey: getGetWatchesQueryKey() });
      qc.invalidateQueries({ queryKey: getGetWatchHighlightsQueryKey() });
      qc.invalidateQueries({ queryKey: getGetAdminDashboardQueryKey() });

      const removedPhotos = (watch?.imagePaths ?? []).filter(
        imagePath => !existingPhotos.includes(imagePath) && isManagedPhotoUrl(imagePath),
      );
      let cleanupNotice: string | undefined;
      if (removedPhotos.length) {
        try {
          await deleteUnusedWatchPhotos(removedPhotos);
        } catch (error) {
          console.error('Watch saved, but removed photo cleanup failed.', error);
          cleanupNotice = c.photoCleanupWarning;
        }
      }
      close(cleanupNotice);
    } catch (error) {
      console.error('Unable to save watch photos and details.', error);
      let cleanupFailed = false;
      if (uploadedPhotos.length) {
        try {
          await deleteUnusedWatchPhotos(uploadedPhotos);
        } catch (cleanupError) {
          console.error('Unable to clean up photos after the watch save failed.', cleanupError);
          cleanupFailed = true;
        }
      }
      setPhotoError(cleanupFailed ? c.photoSaveCleanupError : c.photoSaveError);
    } finally {
      setSaving(false);
    }
  }

  return <div className="modal-shade" role="presentation" onMouseDown={e => e.target === e.currentTarget && close()}><section className="editor-modal" role="dialog" aria-modal="true" aria-labelledby="editor-heading"><div className="modal-head"><div><span className="eyebrow">SAIDI / INVENTORY</span><h2 id="editor-heading">{watch ? c.editWatch : c.addWatch}</h2></div><button className="icon-button" type="button" onClick={() => close()} data-testid="button-close-editor"><X /></button></div>
    <form onSubmit={save} className="admin-form"><div className="form-note slim"><ImageOff size={18} /><span>{c.photoLimitHint}</span></div>
    <div className="watch-photo-picker"><label>{c.photoPickerLabel}<input type="file" accept="image/jpeg,image/png,image/webp,image/heic,image/heif,.heic,.heif" multiple onChange={choosePhotos} data-testid="input-admin-watch-photos" /></label>
      {(existingPhotos.length > 0 || pendingPhotos.length > 0) && <div className="watch-photo-grid">
        {existingPhotos.map((imagePath, index) => <div className="watch-photo-preview" key={`saved-${imagePath}`}>
          <img src={imagePath} alt={`${c.photoPickerLabel} ${index + 1}`} />
          <button type="button" className="watch-photo-remove" onClick={() => setExistingPhotos(current => current.filter(path => path !== imagePath))} aria-label={`${c.removePhoto} ${index + 1}`} data-testid={`button-remove-watch-photo-${index}`}><X size={15} /></button>
        </div>)}
        {pendingPhotos.map((photo, index) => <div className="watch-photo-preview" key={photo.previewUrl}>
          <img src={photo.previewUrl} alt={`${c.photoPickerLabel} ${existingPhotos.length + index + 1}`} />
          <button type="button" className="watch-photo-remove" onClick={() => removePendingPhoto(photo.previewUrl)} aria-label={`${c.removePhoto} ${existingPhotos.length + index + 1}`} data-testid={`button-remove-pending-watch-photo-${index}`}><X size={15} /></button>
        </div>)}
      </div>}
    </div>
    <div className="form-grid">
      <label>{c.brandLabel}<input name="brand" required defaultValue={watch?.brand} data-testid="input-admin-watch-brand" /></label><label>{c.model}<input name="model" defaultValue={watch?.model || ''} data-testid="input-admin-watch-model" /></label>
      <label>{c.referenceNumber}<input name="referenceNumber" defaultValue={watch?.referenceNumber || ''} data-testid="input-reference-number" /></label><label>{c.price} (JOD)<input name="price" type="number" min="0" step="1" required defaultValue={watch?.price ?? ''} data-testid="input-admin-watch-price" /></label>
      <label>{c.originalPrice}<input name="originalPrice" type="number" min="0" step="1" defaultValue={watch?.originalPrice || ''} data-testid="input-original-price" /></label>
      <label>{c.conditionWatch}<select name="condition" defaultValue={watch?.condition || 'Good'} data-testid="select-admin-condition">{Object.values(WatchCondition).map(v => <option key={v}>{v}</option>)}</select></label>
      <label>{c.availabilityLabel}<select name="availability" defaultValue={watch?.availability || 'Available'} data-testid="select-admin-availability">{Object.values(WatchAvailability).map(v => <option key={v}>{v}</option>)}</select></label>
    </div><label>{c.descriptionWatch}<textarea name="description" maxLength={5000} rows={4} defaultValue={watch?.description ?? ''} data-testid="input-admin-description" /></label>
    <label className="check-label"><input type="checkbox" name="featured" defaultChecked={watch?.featured} data-testid="input-admin-featured" />{c.featured}</label>
    {photoError && <div className="inline-error" role="alert" data-testid="status-watch-photo-error">{photoError}</div>}
    <div className="modal-actions"><button type="button" className="button button-outline" onClick={() => close()} data-testid="button-cancel-watch">{c.cancel}</button><button className="button button-dark" disabled={saving || create.isPending || update.isPending} data-testid="button-save-watch"><Save size={15} />{c.saveSettings}</button></div></form>
  </section></div>;
}
type AdminPageProps = { lang: Lang; setLang: (l: Lang) => void };

function AdminTopbar({ lang, setLang, showUserButton = true }: AdminPageProps & { showUserButton?: boolean }) {
  const c = t[lang];
  return <header className="admin-topbar"><Logo compact /><div className="admin-top-right"><span className="admin-pill"><i />{c.admin}</span>{showUserButton && <UserButton />}<LanguageSwitch lang={lang} setLang={setLang} /><BackButton lang={lang} always className="admin-back-button" /></div></header>;
}

function AdminAccessState({ lang, setLang, message, action, showUserButton = true }: AdminPageProps & { message: string; action?: ReactNode; showUserButton?: boolean }) {
  const c = t[lang];
  return <div className="admin-shell" dir={lang === 'ar' ? 'rtl' : 'ltr'}>
    <AdminTopbar lang={lang} setLang={setLang} showUserButton={showUserButton} />
    <main className="admin-signin" role="status" aria-live="polite">
      <span className="eyebrow">SAIDI / PRIVATE</span>
      <div className="admin-signin-icon"><Shield /></div>
      <h1>{c.admin}</h1>
      <p>{message}</p>
      {action}
    </main>
  </div>;
}

function SignInPage({ lang, setLang }: AdminPageProps) {
  const c = t[lang];
  const { isLoaded, isSignedIn } = useAuth();
  const [, navigate] = useLocation();

  useEffect(() => {
    if (isLoaded && isSignedIn) navigate('/admin', { replace: true });
  }, [isLoaded, isSignedIn, navigate]);

  if (!isLoaded || isSignedIn) {
    return <AdminAccessState lang={lang} setLang={setLang} message={c.checkingAdmin} />;
  }

  return <div className="admin-shell" dir={lang === 'ar' ? 'rtl' : 'ltr'}>
    <AdminTopbar lang={lang} setLang={setLang} />
    <main className="admin-signin">
      <span className="eyebrow">SAIDI / PRIVATE</span>
      <h1>{c.signIn}</h1>
      <p>{c.adminNotice}</p>
      <div className="clerk-signin">
        <SignIn routing="hash" forceRedirectUrl="/admin" />
      </div>
    </main>
  </div>;
}

function AdminPage({ lang, setLang }: AdminPageProps) {
  const c = t[lang];
  const auth = useAuth();
  const dashboard = useGetAdminDashboard({
    query: {
      enabled: auth.isLoaded && auth.isSignedIn === true,
      retry: false,
    },
  });

  if (!auth.isLoaded) {
    return <AdminAccessState lang={lang} setLang={setLang} message={c.checkingAdmin} />;
  }
  if (!auth.isSignedIn) {
    return <AdminAccessState
      lang={lang}
      setLang={setLang}
      message={c.signInPrompt}
      action={<Link href="/sign-in" className="button button-dark" data-testid="link-admin-sign-in">{c.signIn}<ArrowLeft size={16} /></Link>}
    />;
  }
  if (dashboard.isPending) {
    return <AdminAccessState lang={lang} setLang={setLang} message={c.checkingAdmin} />;
  }
  if (dashboard.isError) {
    const status = getHttpStatus(dashboard.error);
    if (status === 403) {
      return <AdminAccessState lang={lang} setLang={setLang} message={c.adminUnauthorized} />;
    }
    if (status === 503) {
      return <AdminAccessState lang={lang} setLang={setLang} message={c.adminConfigError} />;
    }
    return <AdminAccessState
      lang={lang}
      setLang={setLang}
      message={status === 401 ? c.adminSessionError : c.error}
      action={<button onClick={() => dashboard.refetch()} className="button button-outline" data-testid="button-retry-admin">{c.retry}</button>}
    />;
  }

  return <AdminDashboard lang={lang} setLang={setLang} />;
}

function AdminQueryClient({ children }: { children: ReactNode }) {
  const { userId } = useAuth();
  const queryClient = useMemo(() => new QueryClient(), [userId]);
  return <QueryClientProvider client={queryClient}>{children}</QueryClientProvider>;
}

function ClerkRoute({ children, lang, setLang }: AdminPageProps & { children: ReactNode }) {
  const publishableKey = import.meta.env.VITE_CLERK_PUBLISHABLE_KEY;
  if (!publishableKey) {
    return <AdminAccessState lang={lang} setLang={setLang} message={t[lang].adminClerkConfigError} showUserButton={false} />;
  }
  return <ClerkProvider publishableKey={publishableKey}>{children}</ClerkProvider>;
}

function AdminRoute({ lang, setLang }: AdminPageProps) {
  return <ClerkRoute lang={lang} setLang={setLang}>
    <AdminQueryClient><AdminPage lang={lang} setLang={setLang} /></AdminQueryClient>
  </ClerkRoute>;
}

function AdminDashboard({ lang, setLang }: AdminPageProps) {
  const c = t[lang]; const qc = useQueryClient(); const [tab, setTab] = useState('dashboard'); const [status, setStatus] = useState(''); const [selected, setSelected] = useState(''); const [editing, setEditing] = useState<Watch | null | 'new'>(null);
  usePageMetadata(lang, `${c.admin} | SAIDI WATCHES`, c.adminNotice, true);
  const dashboard = useGetAdminDashboard(); const watches = useGetWatches({}); const submissions = useGetAdminWatchSubmissions(status ? { status: status as typeof SubmissionStatus[keyof typeof SubmissionStatus] } : undefined);
  const selectedQ = useGetAdminWatchSubmission(selected, { query: { enabled: !!selected, queryKey: getGetAdminWatchSubmissionQueryKey(selected) } });
  const deleteWatch = useDeleteWatch();
const updateSub = useUpdateAdminWatchSubmission();
const deleteSub = useDeleteAdminWatchSubmission();
const settingsQ = useGetBusinessSettings();
  const [notice, setNotice] = useState(''); const [pendingPhotoCleanup, setPendingPhotoCleanup] = useState<string[]>([]); const [retryingPhotoCleanup, setRetryingPhotoCleanup] = useState(false);
  const [notes, setNotes] = useState(''); const [offer, setOffer] = useState(''); const [subStatus, setSubStatus] = useState('New');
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
  function removeSubmission() {
  if (!selected || deleteSub.isPending || updateSub.isPending) return;

  const confirmed = window.confirm(
    lang === 'ar'
      ? 'هل أنت متأكد من حذف هذا الطلب وجميع صوره نهائياً؟ لا يمكن التراجع عن هذا الإجراء.'
      : 'Are you sure you want to permanently delete this request and all its photos? This cannot be undone.'
  );

  if (!confirmed) return;

  const id = selected;

  deleteSub.mutate({ id }, {
    onSuccess: () => {
      setSelected(current => current === id ? '' : current);

      void qc.invalidateQueries({
        queryKey: getGetAdminWatchSubmissionsQueryKey()
      });

      void qc.invalidateQueries({
        queryKey: getGetAdminDashboardQueryKey()
      });

      qc.removeQueries({
        queryKey: getGetAdminWatchSubmissionQueryKey(id),
        exact: true
      });

      setNotice(
        lang === 'ar'
          ? 'تم حذف الطلب وصوره نهائياً.'
          : 'Request and photos permanently deleted.'
      );
    },

    onError: (error) => {
      console.error('Unable to delete submission.', error);

      setNotice(
        lang === 'ar'
          ? 'تعذر حذف الطلب. حاول مرة أخرى.'
          : 'Could not delete the request. Please try again.'
      );
    }
  });
}
  function removeWatch(watch: Watch) {
    if (!window.confirm(c.deleteWatchConfirm)) return;
    deleteWatch.mutate({ id: watch.id }, {
      onSuccess: (result: WatchDeleteResponse) => {
        void qc.invalidateQueries({ queryKey: getGetWatchesQueryKey() });
        void qc.invalidateQueries({ queryKey: getGetWatchHighlightsQueryKey() });
        void qc.invalidateQueries({ queryKey: getGetWatchQueryKey(watch.id) });
        void qc.invalidateQueries({ queryKey: getGetAdminDashboardQueryKey() });
        setPendingPhotoCleanup(result.failedPhotoPaths);
        setNotice(result.failedPhotoPaths.length ? c.watchDeletePartial : c.watchDeleted);
      },
      onError: (error) => {
        console.error('Unable to permanently delete watch.', error);
        setPendingPhotoCleanup([]);
        setNotice(c.watchDeleteFailed);
      },
    });
  }
  async function retryPhotoCleanup() {
    if (!pendingPhotoCleanup.length || retryingPhotoCleanup) return;
    setRetryingPhotoCleanup(true);
    try {
      await deleteUnusedWatchPhotos(pendingPhotoCleanup);
      setPendingPhotoCleanup([]);
      setNotice(c.photoCleanupRetried);
    } catch (error) {
      console.error('Unable to retry watch photo cleanup.', error);
      setNotice(c.photoCleanupRetryFailed);
    } finally {
      setRetryingPhotoCleanup(false);
    }
  }
  function closeEditor(notice?: string) {
    setEditing(null);
    if (notice) setNotice(notice);
  }
  return <div className="admin-shell" dir={lang === 'ar' ? 'rtl' : 'ltr'}>
    <AdminTopbar lang={lang} setLang={setLang} />
    <div className="admin-layout"><aside className="admin-sidebar"><div className="admin-sidebar-label">WORKSPACE <span>AMMAN</span></div>{tabs.map(item => <button key={item.id} className={`admin-tab ${tab === item.id ? 'active' : ''}`} onClick={() => { setTab(item.id); setSelected(''); }} data-testid={`tab-admin-${item.id}`}>{item.icon}{item.label}{tab === item.id && <ArrowLeft size={14} />}</button>)}<div className="sidebar-foot"><span className="live-dot" />{lang === 'ar' ? 'جلسة إدارة' : 'ADMIN SESSION'}</div></aside>
        <main className="admin-main">
          <div className="admin-page-title"><div><span className="eyebrow">SAIDI WATCHES / ADMIN</span><h1>{tabs.find(x => x.id === tab)?.label}</h1></div>{tab === 'watches' && <button className="button button-dark" onClick={() => setEditing('new')} data-testid="button-add-watch"><Plus size={17} />{c.addWatch}</button>}</div>
          {notice && <div className="admin-notice" role="status" aria-live="polite" data-testid="status-admin-notice"><Check size={16} />{notice}{pendingPhotoCleanup.length > 0 && <button type="button" className="text-link" onClick={retryPhotoCleanup} disabled={retryingPhotoCleanup} data-testid="button-retry-photo-cleanup">{retryingPhotoCleanup ? c.sending : c.retryPhotoCleanup}</button>}<button onClick={() => setNotice('')} aria-label="Close notice"><X size={14} /></button></div>}
          {tab === 'dashboard' && <>{dashboard.isLoading ? <LoadingState lang={lang} /> : dashboard.isError ? <ErrorState lang={lang} retry={() => dashboard.refetch()} /> : <div className="stats-grid">{[
            [lang === 'ar' ? 'متاحة' : 'Available', d?.availableWatches ?? 0, 'AVAILABLE'], [lang === 'ar' ? 'محجوزة' : 'Reserved', d?.reservedWatches ?? 0, 'RESERVED'], [lang === 'ar' ? 'مباعة' : 'Sold', d?.soldWatches ?? 0, 'SOLD'], [lang === 'ar' ? 'طلبات جديدة' : 'New inquiries', d?.newSubmissions ?? 0, 'NEW'], [lang === 'ar' ? 'قيد المراجعة' : 'In review', d?.reviewingSubmissions ?? 0, 'REVIEWING'],
          ].map(([label, value, key]) => <div className="stat-card" key={key}><span>{label}</span><strong className="latin" data-testid={`stat-${String(key).toLowerCase()}`}>{value}</strong><small>SAIDI / {key}</small></div>)}</div>}
          <div className="admin-overview-bottom"><div className="admin-panel"><div className="panel-heading"><div><span className="eyebrow">01 / INVENTORY</span><h2>{c.inventory}</h2></div><button className="panel-link" onClick={() => setTab('watches')} data-testid="button-open-inventory">{c.all}<ArrowLeft size={14} /></button></div><p>{watches.data?.total ?? 0} {c.results}</p></div>
          <div className="admin-panel"><div className="panel-heading"><div><span className="eyebrow">02 / INQUIRIES</span><h2>{c.submissions}</h2></div><button className="panel-link" onClick={() => setTab('submissions')} data-testid="button-open-submissions">{c.all}<ArrowLeft size={14} /></button></div><p>{d?.newSubmissions ?? 0} {lang === 'ar' ? 'طلبات جديدة بانتظار المراجعة' : 'new inquiries to review'}</p></div></div></>}
          {tab === 'watches' && <section className="admin-panel inventory-panel">{watches.isLoading ? <LoadingState lang={lang} /> : watches.isError ? <ErrorState lang={lang} retry={() => watches.refetch()} /> : watches.data?.items.length ? <div className="admin-table-wrap"><table className="admin-table"><thead><tr><th>{c.brandLabel}</th><th>{c.price}</th><th>{c.availabilityLabel}</th><th>{c.conditionWatch}</th><th>{c.created}</th><th /></tr></thead><tbody>{watches.data.items.map(w => <tr key={w.id} data-testid={`row-admin-watch-${w.id}`}><td><b>{w.brand}</b><small className="latin"><bdi>{w.model || w.referenceNumber || '—'}</bdi></small></td><td className="latin"><bdi>{money(w.price, lang)} JOD</bdi></td><td>{w.availability}</td><td>{conditionName(w.condition, lang)}</td><td className="latin">{date(w.createdAt, lang)}</td><td className="row-actions"><button onClick={() => setEditing(w)} aria-label={c.editWatch} data-testid={`button-edit-watch-${w.id}`}><Pencil size={15} /></button><button onClick={() => removeWatch(w)} aria-label={c.deleteWatch} title={c.deleteWatch} disabled={deleteWatch.isPending} data-testid={`button-delete-watch-${w.id}`}><Trash2 size={15} /></button></td></tr>)}</tbody></table></div> : <div className="admin-empty"><ImageOff /><h2>{c.noWatches}</h2><p>{c.addFirst}</p><button className="button button-dark" onClick={() => setEditing('new')} data-testid="button-add-first-watch"><Plus size={16} />{c.addWatch}</button></div>}</section>}
          {tab === 'submissions' && <div className="submission-layout"><section className="admin-panel submissions-list"><div className="panel-heading"><div><span className="eyebrow">CUSTOMER INQUIRIES</span><h2>{c.submissions}</h2></div><select value={status} onChange={e => setStatus(e.target.value)} data-testid="select-submission-status"><option value="">{c.allStatuses}</option>{Object.values(SubmissionStatus).map(s => <option key={s}>{s}</option>)}</select></div>
            {submissions.isLoading ? <LoadingState lang={lang} /> : submissions.isError ? <ErrorState lang={lang} retry={() => submissions.refetch()} /> : submissions.data?.length ? submissions.data.map(s => <button key={s.id} className={`submission-row ${selected === s.id ? 'selected' : ''}`} onClick={() => setSelected(s.id)} data-testid={`button-submission-${s.id}`}><div className="submission-avatar">{s.brand.slice(0, 1).toUpperCase()}</div><div className="submission-main"><b>{s.fullName}</b><span>{s.brand}{s.model && <bdi className="latin"> · {s.model}</bdi>}</span><small className="latin">{s.reference} · {date(s.createdAt, lang)}</small></div><span className="status-chip">{statusName(s.status, lang)}</span></button>) : <div className="mini-empty"><ClipboardList /><p>{c.noSubmissions}</p></div>}</section>
            <section className="admin-panel submission-detail">{selected ? selectedQ.isLoading ? <LoadingState lang={lang} /> : selectedQ.isError ? <ErrorState lang={lang} retry={() => selectedQ.refetch()} /> : selectedQ.data ? <><div className="panel-heading"><div><span className="eyebrow">{selectedQ.data.reference}</span><h2>{c.adminDetail}</h2></div><span className="status-chip">{statusName(selectedQ.data.status, lang)}</span></div><SubmissionDetail submission={selectedQ.data} lang={lang} /><div className="admin-form detail-form"><label>{c.status}<select value={subStatus} onChange={e => setSubStatus(e.target.value)} data-testid="select-update-submission-status">{Object.values(SubmissionStatus).map(s => <option key={s}>{s}</option>)}</select></label><label>{c.offer}<input type="number" min="0" step="1" value={offer} onChange={e => setOffer(e.target.value)} data-testid="input-purchase-offer" /></label><label>{c.internalNotes}<textarea rows={4} value={notes} onChange={e => setNotes(e.target.value)} data-testid="input-internal-notes" /></label><button className="button button-dark" onClick={saveSub} disabled={updateSub.isPending} data-testid="button-save-submission">{c.updateSubmission}<Save size={15} /></button>
<button
  type="button"
  className="button"
  style={{ backgroundColor: '#b91c1c', color: '#ffffff', width: '100%' }}
  onClick={removeSubmission}
  disabled={deleteSub.isPending || updateSub.isPending}
  data-testid="button-delete-submission"
>
  {deleteSub.isPending
    ? (lang === 'ar' ? 'جارٍ الحذف...' : 'Deleting...')
    : (lang === 'ar' ? 'حذف الطلب نهائياً' : 'Delete request')}
  <Trash2 size={15} />
</button></div></> : null : <div className="detail-placeholder"><ClipboardList /><p>{lang === 'ar' ? 'اختر طلبًا لعرض التفاصيل' : 'Select an inquiry to see its details'}</p></div>}</section></div>}
          {tab === 'settings' && <SettingsPanel lang={lang} settings={settingsQ.data} loading={settingsQ.isLoading} error={settingsQ.isError} retry={() => settingsQ.refetch()} save={(data) => settingsUpdate.mutate({ data }, { onSuccess: () => { qc.invalidateQueries({ queryKey: getGetBusinessSettingsQueryKey() }); setNotice(c.saved); } })} pending={settingsUpdate.isPending} />}
        </main></div>
    {editing && <WatchEditor key={editing === 'new' ? 'new' : editing.id} watch={editing === 'new' ? undefined : editing} close={closeEditor} lang={lang} />}
  </div>;
}
function SubmissionDetail({ submission: s, lang }: { submission: WatchSubmission; lang: Lang }) {
  const c = t[lang]; return <div className="submission-info"><div className="submission-info-row"><span>{c.customer}</span><b>{s.fullName}</b></div><div className="submission-info-row"><span>{c.whatsapp}</span><a className="latin" href={`https://wa.me/${s.whatsapp.replace(/[^\d]/g, '')}`} target="_blank" rel="noopener noreferrer" data-testid="link-customer-whatsapp">{s.whatsapp}<ExternalLink size={13} /></a></div><div className="submission-info-row">
  <span>{lang === 'ar' ? 'موقع الساعة' : 'Watch location'}</span>
  <b>
    {watchCountries.find(country => country.en === s.watchLocation)?.[lang]
      ?? (s.watchLocation === 'Unknown'
        ? (lang === 'ar' ? 'غير محدد' : 'Unknown')
        : s.watchLocation)}
  </b>
</div>
<div className="submission-info-row"><span>{c.brandLabel} / {c.model}</span><b>{s.brand} <bdi className="latin">{s.model}</bdi></b></div><div className="submission-info-row"><span>{c.conditionLabel}</span><b>{conditionName(s.condition, lang)}</b></div><div className="submission-info-row"><span>{c.working}</span><b>{s.working ? c.workingYes : c.workingNo}</b></div><div className="submission-info-row"><span>{c.box}</span><b>{s.hasBoxAndPapers ? c.boxYes : c.boxNo}</b></div><div className="submission-info-row"><span>{lang === 'ar' ? 'السعر المتوقع' : 'Expected price'}</span><b className="latin"><bdi>{s.expectedPrice == null ? '—' : `${money(s.expectedPrice, lang)} ${s.expectedCurrency ?? 'JOD'}`}</bdi></b></div><div className="submission-description"><span>{c.description}</span><p>{s.description || '—'}</p></div><SubmissionPhotos submissionId={s.id} imagePaths={s.imagePaths} lang={lang} /><div className="submission-info-row"><span>{c.created}</span><b className="latin">{date(s.createdAt, lang)}</b></div></div>;
}
function SubmissionPhotos({ submissionId, imagePaths, lang }: { submissionId: string; imagePaths: string[]; lang: Lang }) {
  const c = t[lang];
  const { getToken } = useAuth();
  const [photoUrls, setPhotoUrls] = useState<string[]>([]);
  const [error, setError] = useState(false);
  const [selectedPhoto, setSelectedPhoto] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    const objectUrls: string[] = [];
    setPhotoUrls([]);
    setError(false);
    setSelectedPhoto(null);
    if (!imagePaths.length) return;

    void (async () => {
      const token = await getToken();
      if (!token) throw new Error('Admin photo access token is unavailable.');
      const photoBlobs = await Promise.all(imagePaths.map(async (_path, index) => {
        const response = await fetch(`/api/admin/watch-submissions/${encodeURIComponent(submissionId)}/photos/${index}`, {
          headers: { Authorization: `Bearer ${token}` },
        });
        if (!response.ok) throw new Error(await readApiError(response));
        return response.blob();
      }));
      if (cancelled) return;
      const loadedPhotos = photoBlobs.map((blob) => URL.createObjectURL(blob));
      objectUrls.push(...loadedPhotos);
      setPhotoUrls(loadedPhotos);
    })().catch((loadError: unknown) => {
      if (!cancelled) {
        console.error('Unable to load private customer submission photos.', loadError);
        setError(true);
      }
    });

    return () => {
      cancelled = true;
      objectUrls.forEach((url) => URL.revokeObjectURL(url));
    };
  }, [submissionId, imagePaths, getToken]);

  if (!imagePaths.length) return null;
  return <>
    <section className="submission-private-photos" aria-label={c.submissionPhotos} data-testid="admin-submission-photos">
      <span>{c.submissionPhotos}</span>
      {error
        ? <p role="alert">{c.submissionPhotosUnavailable}</p>
        : photoUrls.length === 0
          ? <p>{c.submissionPhotosLoading}</p>
          : <div className="submission-private-photo-grid">
            {photoUrls.map((photoUrl, index) => <button key={photoUrl} type="button" onClick={() => setSelectedPhoto(photoUrl)} aria-label={`${c.submissionPhotos} ${index + 1}`} data-testid={`button-view-submission-photo-${index}`}>
              <img src={photoUrl} alt={`${c.submissionPhotos} ${index + 1}`} />
            </button>)}
          </div>}
    </section>
    <DialogPrimitive.Root open={selectedPhoto !== null} onOpenChange={(open) => !open && setSelectedPhoto(null)}>
      <DialogPrimitive.Portal>
        <DialogPrimitive.Overlay className="photo-viewer-overlay" />
        <DialogPrimitive.Content className="photo-viewer-content submission-photo-viewer" aria-describedby={undefined}>
          <DialogPrimitive.Title className="photo-viewer-title">{c.submissionPhotos}</DialogPrimitive.Title>
          <DialogPrimitive.Close className="photo-viewer-close" aria-label={c.closePhotoViewer}><X size={22} aria-hidden="true" /></DialogPrimitive.Close>
          {selectedPhoto && <div className="photo-viewer-stage"><img src={selectedPhoto} alt={c.submissionPhotos} /></div>}
        </DialogPrimitive.Content>
      </DialogPrimitive.Portal>
    </DialogPrimitive.Root>
  </>;
}
function SettingsPanel({ lang, settings, loading, error, retry, save, pending }: { lang: Lang; settings?: any; loading: boolean; error: boolean; retry: () => void; save: (d: BusinessSettingsUpdate) => void; pending: boolean }) {
  const c = t[lang];
  function submit(e: FormEvent<HTMLFormElement>) { e.preventDefault(); const f = new FormData(e.currentTarget); save({ businessName: String(f.get('businessName')), arabicName: String(f.get('arabicName')), instagramUrl: String(f.get('instagramUrl')), whatsappNumber: String(f.get('whatsappNumber')) || null, locationAr: String(f.get('locationAr')), locationEn: String(f.get('locationEn')), headlineAr: String(f.get('headlineAr')), subtitleAr: String(f.get('subtitleAr')), supportTextAr: String(f.get('supportTextAr')) }); }
  if (loading) return <LoadingState lang={lang} />; if (error) return <ErrorState lang={lang} retry={retry} />;
  return <form className="admin-panel settings-form" onSubmit={submit} data-testid="form-business-settings"><div className="form-grid"><label>{c.businessName}<input name="businessName" defaultValue={settings?.businessName || ''} required data-testid="input-business-name" /></label><label>{c.arabicName}<input name="arabicName" defaultValue={settings?.arabicName || ''} required data-testid="input-arabic-name" /></label><label>{c.instagramUrl}<input name="instagramUrl" type="url" pattern="https://.+" defaultValue={settings?.instagramUrl || ''} data-testid="input-instagram-url" /></label><label>{c.waNumber}<input name="whatsappNumber" defaultValue={settings?.whatsappNumber || ''} data-testid="input-store-whatsapp" /></label><label>{c.locationAr}<input name="locationAr" defaultValue={settings?.locationAr || ''} required data-testid="input-location-ar" /></label><label>{c.locationEn}<input name="locationEn" defaultValue={settings?.locationEn || ''} required data-testid="input-location-en" /></label><label>{c.headlineAr}<input name="headlineAr" defaultValue={settings?.headlineAr || ''} required data-testid="input-headline-ar" /></label><label>{c.subtitleAr}<input name="subtitleAr" defaultValue={settings?.subtitleAr || ''} required data-testid="input-subtitle-ar" /></label></div><label>{c.supportTextAr}<textarea name="supportTextAr" rows={4} defaultValue={settings?.supportTextAr || ''} required data-testid="input-support-text-ar" /></label><button className="button button-dark" disabled={pending} data-testid="button-save-settings"><Save size={15} />{c.saveSettings}</button></form>;
}
function NotFoundPage({ lang, setLang }: { lang: Lang; setLang: (l: Lang) => void }) {
  usePageMetadata(lang, lang === 'ar' ? 'هذه الصفحة غير موجودة | ساعات الصعيدي' : 'Page not found | Saidi Watches', t[lang].back, true);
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
    <Route path="/sign-in"><ClerkRoute lang={lang} setLang={setLang}><SignInPage lang={lang} setLang={setLang} /></ClerkRoute></Route>
    <Route path="/admin"><AdminRoute lang={lang} setLang={setLang} /></Route>
    <Route><NotFoundPage lang={lang} setLang={setLang} /></Route>
  </Switch>;
}
function App() {
  return <QueryClientProvider client={publicQueryClient}><CurrencyProvider><TooltipProvider><ErrorBoundary><RootApp /></ErrorBoundary><Toaster /></TooltipProvider></CurrencyProvider></QueryClientProvider>;
}
export default App;
