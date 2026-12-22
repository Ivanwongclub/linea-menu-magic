import { Mail, Phone, MapPin, Clock } from "lucide-react";
import { useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { useAuth } from "@/features/auth/AuthProvider";
import { useVisibleDesigns } from "@/features/editor/hooks/useVisibleDesigns";
import { supabase } from "@/integrations/supabase/client";
import { useScrollAnimation, useStaggeredAnimation } from "@/hooks/use-scroll-animation";
import PageBreadcrumb from "@/components/ui/PageBreadcrumb";

const Contact = () => {
  const [params] = useSearchParams();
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
    subject: params.has("product") || params.has("design") ? "quote" : "",
    product: params.get("product") || "",
    design: params.get("design") || "",
    quantity: "",
    website: "",
    message: "",
  });

  const quote = formData.subject === "quote";
  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (busy || loading) return;
    setBusy(true);
    setFailure("");
    try {
      const { data, error } = await supabase.rpc("sales_submit", {
        p: {
          ...formData,
          key,
          design: quote ? formData.design : "",
          quantity: quote ? formData.quantity : "",
          product: quote ? formData.product : "",
        },
      });
      if (error || !data) throw new Error(error?.message);
      setReceipt({
        ref: data,
        guest: !session,
        url: "/designer-studio/enquiries" + (session ? "?ref=" + data : "#" + key),
      });
      formRef.current?.scrollIntoView({ block: "center" });
    } catch (err) {
      setFailure(
        err instanceof Error && err.message.includes("Too many")
          ? "Please wait ten minutes before sending another request."
          : "Unable to confirm receipt. Check your details and connection, then retry.",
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
    { icon: Mail, title: "Email", content: "info@wincyc.com", href: "mailto:info@wincyc.com", detail: null },
    { icon: Phone, title: "Phone", content: "+852 1234 5678", href: "tel:+85212345678", detail: null },
    {
      icon: MapPin,
      title: "Hong Kong Office",
      content: "Kowloon, Hong Kong",
      detail: "Kwun Tong District",
      href: null,
    },
    { icon: MapPin, title: "China Factory", content: "Guangdong, China", detail: "Dongguan", href: null },
    { icon: Clock, title: "Business Hours", content: "Mon–Fri", detail: "9:00 AM – 6:00 PM (HKT)", href: null },
  ];

  return (
    <>
      <PageBreadcrumb segments={[{ label: "Home", href: "/" }, { label: "Contact" }]} title="Contact Us" />

      {/* Contact Info & Form */}
      <section className="py-24 px-6 lg:px-8 overflow-hidden">
        <div className="max-w-7xl mx-auto">
          <div className="grid grid-cols-1 lg:grid-cols-3 gap-16">
            {/* Contact Info */}
            <div className="lg:col-span-1">
              <h2
                className={`text-2xl font-semibold text-foreground mb-8 transition-all duration-700 ease-out ${
                  infoVisible ? "opacity-100 translate-y-0" : "opacity-0 translate-y-8"
                }`}
              >
                Contact Information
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
            <div ref={formRef} className="lg:col-span-2">
              <h2
                className={`text-2xl font-semibold text-foreground mb-8 transition-all duration-700 ease-out ${
                  formVisible ? "opacity-100 translate-y-0" : "opacity-0 translate-y-8"
                }`}
              >
                {receipt ? "Enquiry received" : quote ? "Request a quote" : "Send an enquiry"}
              </h2>

              {receipt ? (
                <div role="status" className="space-y-4 border p-6">
                  <strong className="text-2xl">{receipt.ref}</strong>
                  <p>
                    {receipt.guest
                      ? "Bookmark the private link below to read replies and respond. Anyone with this link can act on your enquiry. Keep it private."
                      : "Follow replies and quotations in My enquiries."}
                  </p>
                  <Link className="inline-block bg-primary text-primary-foreground px-5 py-3" to={receipt.url}>
                    Track enquiry
                  </Link>
                  {receipt.guest && (
                    <button
                      type="button"
                      className="ml-4 underline"
                      onClick={async () => {
                        try {
                          await navigator.clipboard.writeText(new URL(receipt.url, location.origin).href);
                          setCopyHint("Private link copied");
                        } catch {
                          setCopyHint("Open Track enquiry and bookmark the page.");
                        }
                      }}
                    >
                      Copy private link
                    </button>
                  )}
                  {copyHint && <p>{copyHint}</p>}
                </div>
              ) : (
                <form
                  onSubmit={handleSubmit}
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
                    <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                      <div>
                        <label className="block text-sm text-foreground mb-2">Name *</label>
                        <input
                          type="text"
                          aria-label="name"
                          name="name"
                          maxLength={120}
                          value={formData.name}
                          onChange={handleChange}
                          required
                          className="w-full px-4 py-3 border border-border bg-transparent text-foreground text-sm focus:outline-none focus:border-foreground transition-colors"
                        />
                      </div>
                      <div>
                        <label className="block text-sm text-foreground mb-2">Company</label>
                        <input
                          type="text"
                          aria-label="company"
                          name="company"
                          maxLength={180}
                          value={formData.company}
                          onChange={handleChange}
                          className="w-full px-4 py-3 border border-border bg-transparent text-foreground text-sm focus:outline-none focus:border-foreground transition-colors"
                        />
                      </div>
                    </div>

                    <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                      <div>
                        <label className="block text-sm text-foreground mb-2">Email *</label>
                        <input
                          type="email"
                          aria-label="email"
                          name="email"
                          maxLength={254}
                          value={formData.email}
                          onChange={handleChange}
                          required
                          className="w-full px-4 py-3 border border-border bg-transparent text-foreground text-sm focus:outline-none focus:border-foreground transition-colors"
                        />
                      </div>
                      <div>
                        <label className="block text-sm text-foreground mb-2">Phone</label>
                        <input
                          type="tel"
                          aria-label="phone"
                          name="phone"
                          maxLength={60}
                          value={formData.phone}
                          onChange={handleChange}
                          className="w-full px-4 py-3 border border-border bg-transparent text-foreground text-sm focus:outline-none focus:border-foreground transition-colors"
                        />
                      </div>
                    </div>

                    <div>
                      <label className="block text-sm text-foreground mb-2">Subject *</label>
                      <select
                        aria-label="subject"
                        name="subject"
                        value={formData.subject}
                        onChange={handleChange}
                        required
                        className="w-full px-4 py-3 border border-border bg-transparent text-foreground text-sm focus:outline-none focus:border-foreground transition-colors"
                      >
                        <option value="">Please select</option>
                        <option value="quote">Product Quote</option>
                        <option value="sample">Sample Request</option>
                        <option value="custom">Custom Inquiry</option>
                        <option value="partnership">Partnership</option>
                        <option value="other">Other</option>
                      </select>
                    </div>

                    {quote && (
                      <div className="grid gap-4 md:grid-cols-2 text-sm bg-stone-50 border p-4">
                        <label>
                          Product reference
                          <input
                            className="block w-full p-2 border mt-2"
                            name="product"
                            value={formData.product}
                            onChange={handleChange}
                            maxLength={200}
                          />
                        </label>
                        <label>
                          Quantity (pcs) *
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
                            Saved design · a copy is attached at submission
                            <select
                              className="block w-full p-2 border mt-2"
                              name="design"
                              value={formData.design}
                              onChange={handleChange}
                            >
                              <option value="">No attachment</option>
                              {own.map((r) => (
                                <option key={r.id} value={r.id}>
                                  {r.name}
                                </option>
                              ))}
                              {formData.design && !own.some((r) => r.id === formData.design) && (
                                <option value={formData.design}>
                                  {isLoading ? "Loading…" : "Design unavailable — select another option"}
                                </option>
                              )}
                            </select>
                            {error && "Could not load saved designs."}
                          </label>
                        ) : (
                          <Link
                            className="underline md:col-span-2"
                            to="/designer-studio/login?next=/designer-studio/designs"
                          >
                            Sign in to attach a saved design
                          </Link>
                        )}
                      </div>
                    )}
                    <div>
                      <label className="block text-sm text-foreground mb-2">Message *</label>
                      <textarea
                        aria-label="message"
                        name="message"
                        maxLength={5000}
                        value={formData.message}
                        onChange={handleChange}
                        required
                        rows={3}
                        className="w-full px-4 py-3 border border-border bg-transparent text-foreground text-sm focus:outline-none focus:border-foreground transition-colors resize-none"
                        placeholder="Describe your requirements..."
                      />
                    </div>

                    {failure && (
                      <p role="alert" className="text-red-700">
                        {failure}
                      </p>
                    )}
                    <button
                      disabled={quote && !!formData.design && !own.some((r) => r.id === formData.design)}
                      type="submit"
                      className="px-12 py-4 bg-primary text-primary-foreground text-xs tracking-[0.2em] uppercase rounded-none transition-all duration-300 hover:bg-primary-hover"
                    >
                      {busy ? "Submitting…" : quote ? "Submit RFQ" : "Send Message"}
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
