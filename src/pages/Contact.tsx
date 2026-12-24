import { Items, useShortlist } from "@/components/products/Shortlist";
import { useI18n } from "@/features/i18n/I18nProvider";
import { localizedName } from "@/features/admin/lib/localize";
import { useProduct } from "@/features/products/hooks/useProduct";
import { CatalogueImage } from "@/features/images/CatalogueImage";
import { resolveProductImage } from "@/features/products/utils/resolveProductImage";
import { Mail, Phone, MapPin, Clock } from "lucide-react";
import { useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { useAuth } from "@/features/auth/AuthProvider";
import { useVisibleDesigns } from "@/features/editor/hooks/useVisibleDesigns";
import { supabase } from "@/integrations/supabase/client";
import { useScrollAnimation, useStaggeredAnimation } from "@/hooks/use-scroll-animation";
import PageBreadcrumb from "@/components/ui/PageBreadcrumb";

const Contact = () => {
  const {language} = useI18n();
  const copy = (en:string, tw:string, cn:string) => language === 'en' ? en : language === 'zh-Hant' ? tw : cn;
  const [params] = useSearchParams();
  const list = useShortlist();
  const combined = params.get("list")==="1";
  const { session, loading } = useAuth();
  const [key, setKey] = useState(() => crypto.randomUUID());
  const [receipt, setReceipt] = useState<{ ref: string; url: string; guest: boolean }>();
  const [copyHint, setCopyHint] = useState("");
  const [busy, setBusy] = useState(false);
  const [failure, setFailure] = useState("");
  const { data: designs = [], isLoading, error } = useVisibleDesigns(session?.user.id ?? null);
  const own = designs.filter((row) => row.owner_id === session?.user.id && row.draft_updated_at);
  const { ref: infoRef, isVisible: infoVisible, getDelay: getInfoDelay } = useStaggeredAnimation(5, 100);
  const { ref: formRef, isVisible: formVisible } = useScrollAnimation();

  const [formData, setFormData] = useState({
    name: "",
    company: "",
    email: "",
    phone: "",
    subject: combined || params.has("product") || params.has("design") ? "quote" : "",
    product: params.get("product") || "",
    design: params.get("design") || "",
    quantity: "",
    website: "",
    message: "",
  });

  const quote = formData.subject === "quote";
  const {product} = useProduct(params.get('product') ?? '');
  const selected = quote && product?.slug === formData.product ? product : null;
  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (busy || loading || (combined && !list.valid)) return;
    setBusy(true);
    setFailure("");
    try {
      const { data, error } = await supabase.rpc("sales_submit", {
        p: {
          ...formData,
          ...(combined ? {items:list.rows.map(row=>({id:row.id,quantity:Number(list.values[row.id])}))}
            : selected?.item_code ? {items:[{id:selected.id,quantity:Number(formData.quantity)}]} : {}),
          key,
          design: quote && !combined ? formData.design : "",
          message: combined ? list.lines+"\n\n"+formData.message : formData.message,
          quantity: combined ? String(list.total) : quote ? formData.quantity : "",
          product: combined ? list.codes : quote ? selected?.item_code || formData.product : "",
        },
      });
      if (error || !data) throw new Error(error?.message);
      if (!session) {
        try {
          sessionStorage.setItem("winc.receipt."+data,key);
        } catch { /* The receipt link remains on screen without browser storage. */ }
      }
      setReceipt({
        ref: data,
        guest: !session,
        url: "/designer-studio/enquiries" + (session ? "?ref=" + data : "#" + key),
      });
      formRef.current?.scrollIntoView({ block: "center" });
    } catch (err) {
      setFailure(
        err instanceof Error && err.message.includes("Production review:")
          ? copy("Open the saved design and review the current production rules before requesting a quote.","請開啟已儲存的設計，按最新生產規則覆核後再詢價。","请打开已保存的设计，按最新生产规则复核后再询价。")
          : err instanceof Error && err.message.includes("Too many")
          ? copy('Please wait ten minutes before sending another request.','請於十分鐘後再提交。','请于十分钟后再提交。')
          : copy('Unable to confirm receipt. Check your details and connection, then retry.','未能確認收件，請檢查資料及網絡後重試。','未能确认收件，请检查资料和网络后重试。'),
      );
    } finally {
      setBusy(false);
    }
  };

  const handleChange = (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement>) => {
    setKey(crypto.randomUUID());
    setFormData({ ...formData, [e.target.name]: e.target.value });
  };

  const contactItems = [
    { icon: Mail, title: copy('Email','電郵','邮箱'), content: "info@wincyc.com", href: "mailto:info@wincyc.com", detail: null },
    { icon: Phone, title: copy('Phone','電話','电话'), content: "+852 1234 5678", href: "tel:+85212345678", detail: null },
    {
      icon: MapPin,
      title: copy('Hong Kong Office','香港辦事處','香港办事处'),
      content: copy('Kowloon, Hong Kong','香港九龍','香港九龙'),
      detail: copy('Kwun Tong District','觀塘區','观塘区'),
      href: null,
    },
    { icon: MapPin, title: copy('China Factory','中國廠房','中国厂房'), content: copy('Guangdong, China','中國廣東','中国广东'), detail: copy('Dongguan','東莞','东莞'), href: null },
    { icon: Clock, title: copy('Business Hours','辦公時間','办公时间'), content: copy('Mon–Fri','星期一至五','星期一至五'), detail: copy('9:00 AM – 6:00 PM (HKT)','香港時間上午九時至下午六時','香港时间上午九时至下午六时'), href: null },
  ];

  return (
    <>
      <PageBreadcrumb segments={[{ label: copy('Home','首頁','首页'), href: "/" }, { label: copy('Contact','聯絡我們','联系我们') }]} title={quote ? undefined : copy("Contact Us","聯絡我們","联系我们")} />

      {/* Contact Info & Form */}
      <section className="py-3 md:py-8 px-5 lg:px-8 overflow-hidden">
        <div className="max-w-7xl mx-auto">
          <div className="grid grid-cols-1 lg:grid-cols-3 gap-6 lg:gap-16">
            {/* Contact Info */}
            <div className="lg:col-span-1">
              <h2
                className={`text-xl md:text-2xl font-semibold text-foreground mb-3 md:mb-8 transition-all duration-700 ease-out ${
                  infoVisible ? "opacity-100 translate-y-0" : "opacity-0 translate-y-8"
                }`}
              >
                {copy('Contact Information','聯絡資料','联系信息')}
              </h2>

              <div ref={infoRef} className="space-y-8">
                {contactItems.map((item, index) => (
                  <div
                    key={item.title}
                    className={`flex items-start space-x-4 transition-all duration-500 ease-out ${
                      infoVisible ? "opacity-100 translate-x-0" : "opacity-0 -translate-x-8"
                    }`}
                    style={getInfoDelay(index)}
                  >
                    <item.icon className="w-5 h-5 text-muted-foreground mt-1" strokeWidth={1.5} />
                    <div>
                      <h3 className="text-sm font-medium text-foreground mb-1">{item.title}</h3>
                      {item.href ? (
                        <a
                          href={item.href}
                          className="text-sm text-muted-foreground hover:text-foreground transition-colors"
                        >
                          {item.content}
                        </a>
                      ) : (
                        <p className="text-sm text-muted-foreground">
                          {item.content}
                          {item.detail && (
                            <>
                              <br />
                              {item.detail}
                            </>
                          )}
                        </p>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            </div>

            {/* Contact Form */}
            <div ref={formRef} className="order-first lg:order-none lg:col-span-2">
              <h2
                className={`text-xl md:text-2xl font-semibold text-foreground mb-3 md:mb-8 transition-all duration-700 ease-out ${
                  formVisible ? "opacity-100 translate-y-0" : "opacity-0 translate-y-8"
                }`}
              >
                {receipt ? copy('Enquiry received','已收到查詢','已收到咨询') : quote ? copy('Request a quote','索取報價','索取报价') : copy('Send an enquiry','提交查詢','提交咨询')}
              </h2>

              {receipt ? (
                <div role="status" className="space-y-4 border p-6">
                  <strong className="text-2xl">{receipt.ref}</strong>
                  <p>
                    {receipt.guest
                      ? copy('Bookmark the private link below to read replies and respond. Anyone with this link can act on your enquiry. Keep it private.','請收藏以下私人連結以查看及回覆。持有連結的人均可操作，請勿分享。','请收藏以下私人链接以查看及回复。持有链接的人均可操作，请勿分享。')
                      : copy('Follow replies and quotations in My enquiries.','在我的查詢查看回覆及報價。','在我的咨询查看回复及报价。')}
                  </p>
                  <Link className="inline-block bg-primary text-primary-foreground px-5 py-3" to={receipt.url}>
                    {copy('Track enquiry','跟進查詢','跟进咨询')}
                  </Link>
                  {receipt.guest && (
                    <button
                      type="button"
                      className="ml-4 underline"
                      onClick={async () => {
                        try {
                          await navigator.clipboard.writeText(new URL(receipt.url, location.origin).href);
                          setCopyHint(copy('Private link copied','已複製私人連結','已复制私人链接'));
                        } catch {
                          setCopyHint(copy('Open Track enquiry and bookmark the page.','請開啟跟進查詢並收藏頁面。','请打开跟进咨询并收藏页面。'));
                        }
                      }}
                    >
                      {copy('Copy private link','複製私人連結','复制私人链接')}
                    </button>
                  )}
                  {copyHint && <p>{copyHint}</p>}
                </div>
              ) : (
                <form
                  onSubmit={handleSubmit}
                  onChangeCapture={event => {
                    const field = event.target;
                    if (field instanceof HTMLSelectElement) field.setCustomValidity("");
                  }}
                  onInput={event => {
                    const field = event.target;
                    if (field instanceof HTMLInputElement || field instanceof HTMLSelectElement || field instanceof HTMLTextAreaElement)
                      field.setCustomValidity('');
                  }}
                  onInvalid={event => {
                    const field = event.target;
                    if (!(field instanceof HTMLInputElement || field instanceof HTMLSelectElement || field instanceof HTMLTextAreaElement)) return;
                    field.setCustomValidity(field.validity.valueMissing
                      ? copy('Complete this field.', '請填寫此欄。', '请填写此栏。')
                      : field.name === 'quantity'
                        ? copy('Enter a whole number from 1 to 100,000,000.', '請輸入一至一億之間的整數。', '请输入一至一亿之间的整数。')
                        : copy('Check the email address.', '請核對電郵地址。', '请核对邮箱地址。'));
                  }}
                  className={`space-y-6 transition-all duration-700 ease-out ${
                    formVisible ? "opacity-100 translate-y-0" : "opacity-0 translate-y-12"
                  }`}
                  style={{ transitionDelay: "150ms" }}
                >
                  <fieldset disabled={busy || loading} className="space-y-4">
                    <input
                      hidden
                      name="website"
                      autoComplete="off"
                      value={formData.website}
                      onChange={handleChange}
                    />
                    {combined && <Items list={{...list,update:(id,qty)=>{setKey(crypto.randomUUID());list.update(id,qty)}}}/>}
                    {!combined && selected && <Link to={'/products/'+selected.slug} className="flex items-center gap-4 bg-secondary p-3">
                      <CatalogueImage src={resolveProductImage(selected,'thumb')} alt="" className="h-20 w-20 object-contain" />
                      <span className="flex-1">{localizedName(selected,language)}<small className="block">{selected.item_code}</small></span>
                      <span className="text-xs underline">{copy('View details','查看詳情','查看详情')}</span>
                    </Link>}
                    <div className="grid grid-cols-1 md:grid-cols-2 gap-3 md:gap-6">
                      <div>
                        <label htmlFor="contact-name" className="block text-sm text-foreground mb-2">{copy('Name *','姓名 *','姓名 *')}</label>
                        <input
                          type="text"
                          id="contact-name"
                          name="name"
                          maxLength={120}
                          value={formData.name}
                          onChange={handleChange}
                          required
                          className="w-full px-4 py-3 border border-border bg-transparent text-foreground text-sm focus:outline-none focus:border-foreground transition-colors"
                        />
                      </div>
                      <div>
                        <label htmlFor="contact-company" className="block text-sm text-foreground mb-2">{copy('Company','公司','公司')}</label>
                        <input
                          type="text"
                          id="contact-company"
                          name="company"
                          maxLength={180}
                          value={formData.company}
                          onChange={handleChange}
                          className="w-full px-4 py-3 border border-border bg-transparent text-foreground text-sm focus:outline-none focus:border-foreground transition-colors"
                        />
                      </div>
                    </div>

                    <div className="grid grid-cols-1 md:grid-cols-2 gap-3 md:gap-6">
                      <div>
                        <label htmlFor="contact-email" className="block text-sm text-foreground mb-2">{copy('Email *','電郵 *','邮箱 *')}</label>
                        <input
                          type="email"
                          id="contact-email"
                          name="email"
                          maxLength={254}
                          value={formData.email}
                          onChange={handleChange}
                          required
                          className="w-full px-4 py-3 border border-border bg-transparent text-foreground text-sm focus:outline-none focus:border-foreground transition-colors"
                        />
                      </div>
                      <div>
                        <label htmlFor="contact-phone" className="block text-sm text-foreground mb-2">{copy('Phone','電話','电话')}</label>
                        <input
                          type="tel"
                          id="contact-phone"
                          name="phone"
                          maxLength={60}
                          value={formData.phone}
                          onChange={handleChange}
                          className="w-full px-4 py-3 border border-border bg-transparent text-foreground text-sm focus:outline-none focus:border-foreground transition-colors"
                        />
                      </div>
                    </div>

                    <div>
                      <label htmlFor="contact-subject" className="block text-sm text-foreground mb-2">{copy('Subject *','主題 *','主题 *')}</label>
                      <select
                        id="contact-subject"
                        name="subject" disabled={combined}
                        value={formData.subject}
                        onChange={handleChange}
                        required
                        className="w-full px-4 py-3 border border-border bg-transparent text-foreground text-sm focus:outline-none focus:border-foreground transition-colors"
                      >
                        <option value="">{copy('Please select','請選擇','请选择')}</option>
                        <option value="quote">{copy('Product Quote','產品報價','产品报价')}</option>
                        <option value="sample">{copy('Sample Request','申請樣辦','申请样品')}</option>
                        <option value="custom">{copy('Custom Inquiry','訂製查詢','定制咨询')}</option>
                        <option value="partnership">{copy('Partnership','業務合作','业务合作')}</option>
                        <option value="other">{copy('Other','其他','其他')}</option>
                      </select>
                    </div>

                    {quote && !combined && (
                      <div className="grid gap-4 md:grid-cols-2 text-sm bg-stone-50 border p-4">
                        <label>
                          {copy('Product reference','產品編號','产品编号')}
                          <input
                            className="block w-full p-2 border mt-2"
                            name="product"
                            value={selected?.item_code || formData.product} readOnly={!!selected}
                            onChange={handleChange}
                            maxLength={200}
                          />
                        </label>
                        <label>
                          {copy('Quantity (pcs) *','數量（件） *','数量（件） *')}
                          <input
                            className="block w-full p-2 border mt-2"
                            name="quantity"
                            type="number"
                            min={1}
                            max={100000000}
                            required
                            value={formData.quantity}
                            onChange={handleChange}
                          />
                        </label>
                        {session ? (
                          <label className="md:col-span-2">
                            {copy('Saved design · a copy is attached at submission','已儲存設計（提交時附上副本）','已保存设计（提交时附上副本）')}
                            <select
                              className="block w-full p-2 border mt-2"
                              name="design"
                              value={formData.design}
                              onChange={handleChange}
                            >
                              <option value="">{copy('No attachment','不附設計','不附设计')}</option>
                              {own.map((r) => (
                                <option key={r.id} value={r.id}>
                                  {r.name}
                                </option>
                              ))}
                              {formData.design && !own.some((r) => r.id === formData.design) && (
                                <option value={formData.design}>
                                  {isLoading ? copy('Loading…','載入中…','加载中…') : copy('Design unavailable — select another option','設計無法使用，請重新選擇','设计不可用，请重新选择')}
                                </option>
                              )}
                            </select>
                            {error && copy('Could not load saved designs.','無法載入已儲存設計。','无法加载已保存设计。')}
                          </label>
                        ) : (
                          <Link
                            className="underline md:col-span-2"
                            to="/designer-studio/login?next=/designer-studio/designs"
                          >
                            {copy('Sign in to attach a saved design','登入以附上設計','登录以附上设计')}
                          </Link>
                        )}
                      </div>
                    )}
                    <div>
                      <label htmlFor="contact-message" className="block text-sm text-foreground mb-2">{copy('Message *','需求說明 *','需求说明 *')}</label>
                      <textarea
                        id="contact-message"
                        name="message"
                        maxLength={combined ? 4200 : 5000}
                        value={formData.message}
                        onChange={handleChange}
                        required
                        rows={3}
                        className="w-full px-4 py-3 border border-border bg-transparent text-foreground text-sm focus:outline-none focus:border-foreground transition-colors resize-none"
                        placeholder={copy("Size, colour and delivery date…","所需尺寸、顏色及交貨日期…","所需尺寸、颜色及交货日期…")}
                      />
                    </div>

                    {failure && (
                      <p role="alert" className="text-red-700">
                        {failure}
                      </p>
                    )}
                    <button
                      disabled={combined ? !list.valid : quote && !!formData.design && !own.some((r) => r.id === formData.design)}
                      type="submit"
                      data-mobile-bar="" className="max-sm:fixed max-sm:inset-x-0 max-sm:bottom-0 max-sm:z-30 max-sm:w-full max-sm:pb-[calc(16px+env(safe-area-inset-bottom))] px-12 py-4 bg-primary text-primary-foreground text-xs tracking-[0.2em] uppercase rounded-none transition-all duration-300 hover:bg-primary-hover"
                    >
                      {busy ? copy('Submitting…','提交中…','提交中…') : quote ? copy('Submit RFQ','提交詢價','提交询价') : copy('Send Message','發送訊息','发送消息')}
                    </button>
                  </fieldset>
                </form>
              )}
            </div>
          </div>
        </div>
      </section>
    </>
  );
};

export default Contact;
