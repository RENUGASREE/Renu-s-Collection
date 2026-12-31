import { Link } from "react-router-dom";
import Footer from "@/components/footer";
import { SEO } from "@/components/SEO";
import { FileText } from "lucide-react";

export default function TermsAndConditions() {
  return (
    <div className="min-h-screen bg-background text-foreground flex flex-col">
      <SEO
        title="Terms and Conditions - Renu's Collections"
        description="Terms and Conditions for Renu's Collections (renuscollections.com). Read about handmade jewelry, customisation, Razorpay payments, Tamil Nadu shipping, cancellations, and support."
        keywords="Renu's Collections terms and conditions, renuscollections.com terms, handmade jewelry terms"
        url="https://renuscollections.com/terms-and-conditions"
        canonicalUrl="https://renuscollections.com/terms-and-conditions"
      />

      <main className="flex-1 container mx-auto px-4 sm:px-6 py-10 sm:py-14 max-w-4xl">
        <div className="mb-8 text-center">
          <div className="inline-flex items-center gap-2 px-3.5 py-1 rounded-full border border-primary/25 bg-primary/5 text-primary text-xs font-medium mb-4">
            <FileText className="w-3.5 h-3.5" />
            <span>Legal &amp; Store Terms</span>
          </div>
          <h1 className="text-3xl sm:text-4xl font-playfair font-bold text-foreground mb-3">
            Terms and Conditions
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
              1. Website Usage &amp; Eligibility
            </h2>
            <p>
              Welcome to Renu&apos;s Collections (
              <a href="https://renuscollections.com" className="text-primary hover:underline">
                https://renuscollections.com
              </a>
              ). By accessing our website, creating an account, or placing an order, you agree to
              be bound by these Terms and Conditions and our{" "}
              <Link to="/privacy-policy" className="text-primary hover:underline">
                Privacy Policy
              </Link>
              . You confirm that you are legally competent to enter into a binding transaction under
              applicable Indian law, or are using the website under the supervision of a parent or
              legal guardian.
            </p>
          </section>

          <section className="space-y-3">
            <h2 className="text-xl font-playfair font-semibold text-foreground">
              2. Handmade Product Characteristics, Descriptions &amp; Photographs
            </h2>
            <p>
              Every piece offered by Renu&apos;s Collections is individually handcrafted. Because of
              the artisanal nature of our jewelry and natural/glass bead materials, slight
              variations in bead shade, translucency, surface texture, and hand-assembled finish are
              normal and make each piece unique. Product photographs are provided for visual
              guidance; actual colours may appear slightly different depending on lighting and your
              device screen.
            </p>
          </section>

          <section className="space-y-3">
            <h2 className="text-xl font-playfair font-semibold text-foreground">
              3. Product Customisation &amp; Charm Selection
            </h2>
            <p>
              Customers may personalize eligible catalog items and design custom pieces using our
              interactive Studio (including bead placement, wrist size, hardware finish, closure
              options, and optional charms). Please note the following product disclosure:
            </p>
            <div className="rounded-xl border border-primary/25 bg-primary/5 px-4 py-3 text-foreground font-medium text-sm">
              &ldquo;Charm design is selected from available stock and may differ from the photos shown.&rdquo;
            </div>
            <p>
              Where an option is marked as a seller assortment or random variant, components are
              chosen from available inventory at the time of crafting.
            </p>
          </section>

          <section className="space-y-3">
            <h2 className="text-xl font-playfair font-semibold text-foreground">
              4. Product Pricing &amp; Availability
            </h2>
            <p>
              All prices are listed in Indian Rupees (INR / ₹). For custom Studio designs, total
              pricing is dynamically calculated from the selected base materials, beads, charms,
              and applicable craftsmanship/making charges. All products and custom materials are
              subject to live stock availability. If an item or material becomes unavailable after an
              order is submitted, we will notify you and cancel or refund the unavailable portion.
            </p>
          </section>

          <section className="space-y-3">
            <h2 className="text-xl font-playfair font-semibold text-foreground">
              5. Orders &amp; Order Acceptance
            </h2>
            <p>
              Submitting an order at checkout constitutes an offer to purchase. An order is accepted
              once confirmed by our system (and, for online payments, once payment is verified). We
              reserve the right to decline or cancel any order due to stock unavailability, pricing
              or technical errors, suspected fraudulent activity, or delivery addresses outside our
              serviceable area.
            </p>
          </section>

          <section className="space-y-3">
            <h2 className="text-xl font-playfair font-semibold text-foreground">
              6. Payments &amp; Razorpay Processing
            </h2>
            <p>
              Online payments at checkout are processed through <strong>Razorpay</strong> (supporting
              cards, UPI, netbanking, and other payment instruments enabled on Razorpay). All online
              payments are encrypted, handled directly by Razorpay, and verified server-side before
              order fulfillment. Any additional payment options, if offered, are shown at checkout
              and are subject to change.
            </p>
          </section>

          <section className="space-y-3">
            <h2 className="text-xl font-playfair font-semibold text-foreground">
              7. Shipping &amp; Delivery
            </h2>
            <p className="text-xs italic">
              The shipping and delivery details below reflect our current operating information and
              may be updated from time to time.
            </p>
            <ul className="list-disc pl-5 space-y-1.5">
              <li>
                <strong className="text-foreground">Delivery Area:</strong> Renu&apos;s Collections
                currently fulfills and delivers orders exclusively to addresses within{" "}
                <strong>Tamil Nadu, India</strong>.
              </li>
              <li>
                <strong className="text-foreground">Shipping Charges:</strong> Orders within Tamil
                Nadu with an order value below ₹1,000 incur a standard shipping charge of ₹100.
                Orders of ₹1,000 or more qualify for free shipping. The applicable shipping charge
                is displayed at checkout before payment.
              </li>
              <li>
                <strong className="text-foreground">Estimated Delivery Window:</strong> Under
                current operations, estimated delivery is <strong>5–7 business days</strong>{" "}
                (excluding Saturdays and Sundays, IST) from order placement. Delivery estimates are
                indicative and may vary due to courier operations or unforeseen circumstances.
              </li>
            </ul>
          </section>

          <section className="space-y-3">
            <h2 className="text-xl font-playfair font-semibold text-foreground">
              8. Cancellation, Returns &amp; Refunds
            </h2>
            <p className="text-xs italic">
              The cancellation and refund details below reflect our current operating information
              and may be updated from time to time.
            </p>
            <ul className="list-disc pl-5 space-y-2">
              <li>
                <strong className="text-foreground">Order Cancellation Window:</strong> Customers may
                cancel eligible orders within <strong>24 hours</strong> of order placement directly
                from the Orders / Order Details page. After 24 hours, self-service cancellation is
                no longer available as crafting or dispatch preparation may already be underway.
              </li>
              <li>
                <strong className="text-foreground">Refunds on Cancelled Paid Orders:</strong> When a
                paid order is cancelled within the eligible window, your refund is initiated within{" "}
                <strong>24 hours</strong>. Once processed, the amount is credited back to your
                original payment method within <strong>5–7 business days</strong>, subject to your
                bank or payment provider&apos;s processing timelines.
              </li>
              <li>
                <strong className="text-foreground">Post-Delivery Assistance:</strong> If your order
                arrives damaged or incorrect, please contact our support team at{" "}
                <a href="mailto:renuscollection05@gmail.com" className="text-primary hover:underline">
                  renuscollection05@gmail.com
                </a>{" "}
                with your order number so we can review and assist you.
              </li>
            </ul>
          </section>

          <section className="space-y-3">
            <h2 className="text-xl font-playfair font-semibold text-foreground">
              9. Customer Responsibilities
            </h2>
            <p>
              You agree to provide accurate contact information, email address, phone number, and a
              valid Tamil Nadu shipping address when placing orders. You are responsible for
              maintaining the confidentiality of your account credentials and for refraining from
              any unauthorized scraping, interference, or misuse of the website.
            </p>
          </section>

          <section className="space-y-3">
            <h2 className="text-xl font-playfair font-semibold text-foreground">
              10. Intellectual Property
            </h2>
            <p>
              All content on{" "}
              <a href="https://renuscollections.com" className="text-primary hover:underline">
                https://renuscollections.com
              </a>
              —including the Renu&apos;s Collections name, branding, product photographs, Studio
              visuals, and website text—is the property of Renu&apos;s Collections and may not be
              copied, reproduced, or used for commercial purposes without prior written consent.
            </p>
          </section>

          <section className="space-y-3">
            <h2 className="text-xl font-playfair font-semibold text-foreground">
              11. Limitation of Liability
            </h2>
            <p>
              To the fullest extent permitted by applicable law, Renu&apos;s Collections shall not be
              liable for any indirect, incidental, special, or consequential damages arising from
              your use of the website, delays caused by courier partners or events beyond our
              reasonable control, or unauthorized access resulting from failure to safeguard account
              credentials. Our aggregate liability in relation to any order shall not exceed the
              amount paid by you for that order.
            </p>
          </section>

          <section className="space-y-3 border-t border-border pt-6">
            <h2 className="text-xl font-playfair font-semibold text-foreground">
              12. Contact &amp; Support Information
            </h2>
            <p>
              For order support, custom enquiries, or questions regarding these Terms and Conditions,
              please reach out to us:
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
              <p>
                Contact Form:{" "}
                <Link to="/contact" className="text-primary hover:underline">
                  https://renuscollections.com/contact
                </Link>
              </p>
              <p>Location: Tamil Nadu, India</p>
            </div>
          </section>
        </div>
      </main>

      <Footer />
    </div>
  );
}
