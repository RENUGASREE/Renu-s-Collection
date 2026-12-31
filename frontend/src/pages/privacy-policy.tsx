import { Link } from "react-router-dom";
import Footer from "@/components/footer";
import { SEO } from "@/components/SEO";
import { Shield, Lock, Mail, Database, CreditCard, Server } from "lucide-react";

export default function PrivacyPolicy() {
  return (
    <div className="min-h-screen bg-background text-foreground flex flex-col">
      <SEO
        title="Privacy Policy - Renu's Collections"
        description="Privacy Policy for Renu's Collections (renuscollections.com). Learn how we collect, use, store, and protect your personal information, Razorpay payments, Supabase storage, and transactional Gmail notifications."
        keywords="Renu's Collections privacy policy, renuscollections.com privacy, jewelry store data protection"
        url="https://renuscollections.com/privacy-policy"
        canonicalUrl="https://renuscollections.com/privacy-policy"
      />

      <main className="flex-1 container mx-auto px-4 sm:px-6 py-10 sm:py-14 max-w-4xl">
        <div className="mb-8 text-center">
          <div className="inline-flex items-center gap-2 px-3.5 py-1 rounded-full border border-primary/25 bg-primary/5 text-primary text-xs font-medium mb-4">
            <Shield className="w-3.5 h-3.5" />
            <span>Legal &amp; Privacy</span>
          </div>
          <h1 className="text-3xl sm:text-4xl font-playfair font-bold text-foreground mb-3">
            Privacy Policy
          </h1>
          <p className="text-sm text-muted-foreground">
            Effective for <span className="font-medium text-foreground">Renu&apos;s Collections</span> (
            <a href="https://renuscollections.com" className="text-primary hover:underline">
              https://renuscollections.com
            </a>
            ) &bull; Last updated: December 31, 2026
          </p>
        </div>

        <div className="bg-card border border-border rounded-2xl shadow-sm p-6 sm:p-10 space-y-8 text-sm sm:text-base leading-relaxed text-muted-foreground">
          <section className="space-y-3">
            <h2 className="text-xl font-playfair font-semibold text-foreground">
              1. Introduction
            </h2>
            <p>
              Renu&apos;s Collections (&ldquo;we&rdquo;, &ldquo;our&rdquo;, or &ldquo;us&rdquo;) operates the
              e-commerce website{" "}
              <a href="https://renuscollections.com" className="text-primary hover:underline">
                https://renuscollections.com
              </a>{" "}
              (including{" "}
              <a href="https://www.renuscollections.com" className="text-primary hover:underline">
                https://www.renuscollections.com
              </a>
              , which redirects to our primary domain). We respect your privacy and are committed to
              protecting the personal information you share with us when you browse our catalog,
              create an account, design custom jewelry in our Studio, or place an order.
            </p>
          </section>

          <section className="space-y-3">
            <h2 className="text-xl font-playfair font-semibold text-foreground">
              2. Information We Collect
            </h2>
            <p>We collect only the information necessary to operate our store and fulfill your orders:</p>
            <ul className="list-disc pl-5 space-y-2">
              <li>
                <strong className="text-foreground">Account &amp; Registration Details:</strong> When you
                register an account, we collect your name, email address, and password (stored in
                cryptographically hashed form).
              </li>
              <li>
                <strong className="text-foreground">Contact &amp; Shipping Information:</strong> During
                checkout or when saving addresses in your account, we collect recipient full name,
                street address lines, city, state (Tamil Nadu), PIN code, country, and phone number
                so we can deliver your order and contact you regarding delivery.
              </li>
              <li>
                <strong className="text-foreground">Order &amp; Customisation Details:</strong> We
                record your purchased items, quantities, pricing, order notes, optional coupon codes,
                product customisation choices (such as charm selections), and Studio bracelet
                configurations (such as wrist size, bead/charm placement, and finish).
              </li>
              <li>
                <strong className="text-foreground">Customer Support &amp; Reviews:</strong> If you
                submit a message via our{" "}
                <Link to="/contact" className="text-primary hover:underline">
                  Contact page
                </Link>{" "}
                or post a product review, we collect the information you provide (such as your name,
                email address, optional phone number, subject, message, rating, and review text).
              </li>
              <li>
                <strong className="text-foreground">Payment Metadata:</strong> For online payments,
                we record your selected payment method and Razorpay order/payment reference IDs for
                order verification and refund tracking. We do <strong>not</strong> collect or store
                your credit/debit card numbers, CVV, bank passwords, or UPI PINs.
              </li>
            </ul>
          </section>

          <section className="space-y-3">
            <h2 className="text-xl font-playfair font-semibold text-foreground">
              3. How We Use Your Information
            </h2>
            <ul className="list-disc pl-5 space-y-2">
              <li>To create and authenticate your customer account and preserve your cart, wishlist, and saved Studio designs.</li>
              <li>To craft, process, verify, ship, and deliver your jewelry orders within Tamil Nadu.</li>
              <li>To send transactional emails, including order confirmations, payment confirmations, shipping/tracking updates, refund notifications, and password-reset links.</li>
              <li>To notify our store administration of new orders and customer support enquiries so we can fulfill and assist you promptly.</li>
              <li>To prevent duplicate or fraudulent transactions and maintain accurate inventory and order records.</li>
            </ul>
          </section>

          <section className="space-y-4">
            <h2 className="text-xl font-playfair font-semibold text-foreground">
              4. Third-Party Services &amp; Infrastructure
            </h2>
            <p>
              We rely on trusted third-party infrastructure and service providers to operate Renu&apos;s
              Collections securely. Each provider receives only the data required for its function:
            </p>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 pt-1">
              <div className="rounded-xl border border-border bg-background/60 p-4 space-y-1.5">
                <div className="flex items-center gap-2 font-semibold text-foreground">
                  <CreditCard className="w-4 h-4 text-primary" />
                  <span>Razorpay (Payments)</span>
                </div>
                <p className="text-xs sm:text-sm">
                  Processes online payments (cards, UPI, netbanking, and wallets) directly through
                  Razorpay&apos;s encrypted checkout. Payment credentials are handled by Razorpay in
                  accordance with its security and privacy standards.
                </p>
              </div>
              <div className="rounded-xl border border-border bg-background/60 p-4 space-y-1.5">
                <div className="flex items-center gap-2 font-semibold text-foreground">
                  <Database className="w-4 h-4 text-primary" />
                  <span>Supabase (Database &amp; Storage)</span>
                </div>
                <p className="text-xs sm:text-sm">
                  Hosts our PostgreSQL database (storing accounts, addresses, orders, reviews, and
                  catalog data) and file storage for product and Studio imagery.
                </p>
              </div>
              <div className="rounded-xl border border-border bg-background/60 p-4 space-y-1.5">
                <div className="flex items-center gap-2 font-semibold text-foreground">
                  <Server className="w-4 h-4 text-primary" />
                  <span>Render (Website &amp; API Hosting)</span>
                </div>
                <p className="text-xs sm:text-sm">
                  Hosts our frontend web application and backend API services over HTTPS, processing
                  authenticated requests between your browser and our database.
                </p>
              </div>
              <div className="rounded-xl border border-border bg-background/60 p-4 space-y-1.5">
                <div className="flex items-center gap-2 font-semibold text-foreground">
                  <Mail className="w-4 h-4 text-primary" />
                  <span>Google Gmail API (Transactional Email)</span>
                </div>
                <p className="text-xs sm:text-sm">
                  Delivers business-related transactional emails from our store email account, such as
                  order confirmations, shipping updates, password resets, and contact enquiries.
                </p>
              </div>
            </div>
          </section>

          <section className="space-y-3 rounded-xl border border-primary/20 bg-primary/5 p-5">
            <h2 className="text-xl font-playfair font-semibold text-foreground">
              5. Google Gmail API &amp; OAuth Data Disclosure
            </h2>
            <p>
              Our email notification service integrates with the Google Gmail REST API using OAuth 2.0
              credentials authorized exclusively for Renu&apos;s Collections&apos; own store sender
              account (
              <span className="font-medium text-foreground">renuscollection05@gmail.com</span>).
            </p>
            <ul className="list-disc pl-5 space-y-1.5">
              <li>
                <strong className="text-foreground">Purpose of Access:</strong> Used strictly to send
                outbound, business-related transactional emails—specifically order confirmations,
                payment received notices, shipping updates, refund notifications, password-reset
                emails, contact form forwards, and internal admin order alerts.
              </li>
              <li>
                <strong className="text-foreground">Permission Scope:</strong> Our integration only
                requests and uses permission to send email (<code className="text-xs bg-background px-1.5 py-0.5 rounded border border-border">gmail.send</code> /{" "}
                <code className="text-xs bg-background px-1.5 py-0.5 rounded border border-border">messages/send</code>) from our store account.
              </li>
              <li>
                <strong className="text-foreground">What We Do Not Do:</strong> We do <strong>not</strong>{" "}
                ask customers to sign in with Google to access their Gmail, we do <strong>not</strong>{" "}
                read, scan, or access any customer&apos;s personal Gmail inbox or messages, and we do{" "}
                <strong>not</strong> use any Google data for advertising, marketing profiling, or
                unrelated purposes.
              </li>
            </ul>
          </section>

          <section className="space-y-3">
            <h2 className="text-xl font-playfair font-semibold text-foreground flex items-center gap-2">
              <Lock className="w-4 h-4 text-primary" />
              <span>6. Data Storage, Security &amp; Retention</span>
            </h2>
            <p>
              All website traffic is served over HTTPS. Customer passwords are hashed before storage,
              and online payments are verified server-side using cryptographic signatures. We do not
              sell, rent, or trade your personal information to third parties.
            </p>
            <p>
              We retain your account, address, and order records for as long as necessary to maintain
              your account, fulfill and support your orders, comply with applicable legal and
              accounting obligations, and resolve disputes.
            </p>
          </section>

          <section className="space-y-3">
            <h2 className="text-xl font-playfair font-semibold text-foreground">
              7. Your Privacy Rights &amp; Choices
            </h2>
            <p>You can:</p>
            <ul className="list-disc pl-5 space-y-1.5">
              <li>View and update your profile details and saved delivery addresses in your Account page.</li>
              <li>Request access to, correction of, or deletion of your personal data by emailing us at{" "}
                <a href="mailto:renuscollection05@gmail.com" className="text-primary hover:underline">
                  renuscollection05@gmail.com
                </a>.
              </li>
            </ul>
          </section>

          <section className="space-y-3 border-t border-border pt-6">
            <h2 className="text-xl font-playfair font-semibold text-foreground">
              8. Contact Us
            </h2>
            <p>
              If you have any questions or concerns about this Privacy Policy or how your data is
              handled, please contact us:
            </p>
            <div className="text-foreground space-y-1 text-sm">
              <p><strong>Renu&apos;s Collections</strong></p>
              <p>
                Website:{" "}
                <a href="https://renuscollections.com" className="text-primary hover:underline">
                  https://renuscollections.com
                </a>
              </p>
              <p>
                Email:{" "}
                <a href="mailto:renuscollection05@gmail.com" className="text-primary hover:underline">
                  renuscollection05@gmail.com
                </a>
              </p>
              <p>Location: Tamil Nadu, India</p>
            </div>
            <p className="pt-2 text-xs">
              Please also review our{" "}
              <Link to="/terms-and-conditions" className="text-primary hover:underline font-medium">
                Terms and Conditions
              </Link>
              .
            </p>
          </section>
        </div>
      </main>

      <Footer />
    </div>
  );
}
