import "server-only";
import type { Person, Article } from "./public-directory";
export const directory: Person[] = [
  [
    "Aryan Waheed",
    "CEO & Co Founder",
    "Aryan works with business owners to turn everyday tasks into software their teams can use.",
  ],
  [
    "Muhammad Yassen",
    "COO & Co Founder",
    "Muhammad coordinates operations and project delivery.",
  ],
  [
    "Eman Choudhary",
    "Head of Design & Engineering",
    "Eman brings product design and engineering together.",
  ],
  [
    "Hammad ur Rehman",
    "Manager",
    "Hammad helps coordinate the team’s day-to-day work.",
  ],
  [
    "Abdullah Nisar",
    "Software Developer / Engineer",
    "Abdullah develops software for business workflows.",
  ],
  [
    "Ikram Ul Haq",
    "Wordpress",
    "Ikram builds and maintains WordPress websites.",
  ],
  [
    "Qurat_ul_ain",
    "Team Member",
    "Qurat_ul_ain contributes to design and creative work.",
  ],
  [
    "Syed Zain Ul Abdin",
    "Team Member",
    "Syed supports digital marketing and sales.",
  ],
].map(([full_name, role, bio], i) => ({
  full_name,
  role,
  bio,
  feature_on_homepage: true,
  photo_url: i === 0 ? "/work/aryan-waheed.webp" : null,
}));

function draft(
  slug: string,
  title: string,
  category: string,
  related_service: string,
  related_project: string,
  cover: string,
  image_alt: string,
  excerpt: string,
  content: string,
): Article & { status: "Draft"; review_status: "pending" } {
  return {
    slug,
    title,
    category,
    related_service,
    related_project,
    excerpt,
    content,
    created_at: "2026-12-18",
    published_at: null,
    featured_image_url:
      related_project === "spectrum-marketers"
        ? "/mobile-iPad_Pro_11_ (1).webp"
        : "/work/" + cover + ".webp",
    image_alt:
      related_project === "spectrum-marketers"
        ? "Spectrum Marketers product catalogue"
        : image_alt,
    author_name: "",
    tags: "",
    featured: false,
    meta_title: title,
    meta_description: excerpt,
    status: "Draft",
    review_status: "pending",
  };
}
const bakery = "bake-bazaar-mart",
  transport = "mitms",
  distribution = "spectrum-marketers";
const shop = [
  "bakery-store",
  "Bake Bazaar Mart storefront and mobile shopping presentation",
] as const;
export const drafts = [
  draft(
    "online-store-cost-pakistan",
    "What should an online store cost in Pakistan?",
    "Commerce",
    "ecommerce-development",
    bakery,
    ...shop,
    "Decide whether checkout accepts an order or asks your staff to confirm it. That choice can change the entire quote.",
    `
Imagine two shops selling the same box of biscuits. One packs from a shelf. The other prints an edible logo and needs approval before baking. Both could ask for a website with twenty products. Only one needs a place to exchange artwork and agree on a deadline.

## Compare three quotes on equal terms

**A small catalogue.** Ask for a price that covers preparing photos, entering variants, testing delivery areas and sending one order through cash on delivery. Specify how many items the supplier will enter. A template can work well if someone on staff has time to keep it current.

**Custom orders.** Bring an awkward example to the demo. Can a buyer change the size after requesting a date? Who sees that the price changed? A manual callback can be sensible at low volume. Budget for scheduling and an approval history when two people start promising the same slot.

**Shared inventory.** If a counter sale changes what is available online, quote the connection to the till separately. Include product code matching, returns, stock counts and recovery after an outage. A nightly file costs less effort to run but leaves a window for overselling.

## Copy this into a quote request

- We sell ___ items in ___ variants and ship to ___ areas.
- Our staff will supply ___ photos and enter ___ products.
- Show the total before confirmation, including delivery and any payment charges.
- Price setup, optional integrations and training separately in an agreed currency.
- Itemise hosting, domain renewals, subscriptions, payment fees, backups and support for a year.
- Demonstrate a cancellation and a refund. Name the person who will own the accounts.

Compare the first year by adding setup, twelve months of running costs and estimated transaction fees at the same order volume. Ask which costs continue even in a quiet month.

Use the [Bake Bazaar Mart presentation](/portfolio/bake-bazaar-mart) to mark the parts you need. Bring that list when you [scope an online store](/services/ecommerce-development).
`,
  ),
  draft(
    "bakery-orders",
    "When a bakery order needs more than a shopping cart",
    "Commerce",
    "wordpress-and-shopify",
    bakery,
    ...shop,
    "Choose when to promise a pickup time. A customer can pay for a cake long before the kitchen knows it can make one.",
    `
Consider this illustrative order. A customer chooses an eight-inch strawberry cake for Saturday at four, enters “Happy birthday, Noor” and heads for checkout. There are berries in the fridge but the decorator already has a full afternoon.

## Separate ingredients from capacity

A cake size changes the price and the servings. It can also change the size of the box, the time needed to cool the sponge and how many letters will fit. Show the message on a review screen with the size and flavour. Let the buyer edit it there without losing the pickup request.

Reserve a pickup slot only if the kitchen calendar is reliable. Otherwise label the action “Request pickup” and tell the buyer how the bakery will respond. Instant confirmation saves a call. Manual confirmation gives a small team room to check special requests.

## Follow the order into the kitchen

1. Record the exact options and the requested local time together.
2. Check ingredients, packaging and decorating capacity before confirming.
3. Offer another time if Saturday fills up. Keep the original request visible until the buyer agrees.
4. Send the confirmed details to both the buyer and the person writing the icing.
5. Release the slot and reserved stock if the order is cancelled.

Try the same purchase on a phone with a long message and a browser back step. A missing sentence is cheaper to fix before the cake leaves the kitchen.

Look at [Bake Bazaar Mart](/portfolio/bake-bazaar-mart) for the shopping view. For a [store design discussion](/services/ui-ux-design), bring one order that usually takes several calls.
`,
  ),
  draft(
    "last-item",
    "When two salespeople sell the last item",
    "Operations",
    "point-of-sale-systems",
    distribution,
    "mitms-planning",
    "An example of reserving resources in MITMS",
    "Pick the moment a unit stops being available to the next buyer. A green stock label can go stale while a salesperson is still talking.",
    `
A distributor has one bottle on a shelf. A counter assistant adds it to a basket while a colleague prepares a phone order. Both see one available. Refreshing the screen faster still leaves a gap between reading that count and claiming the bottle.

## Give a reservation a job

Separate physical stock from commitments. With one on hand and one reserved, the available count is zero. Ask the system to check availability and record the hold together. Only one request should succeed. Give the second person a useful choice such as joining a waiting list.

Holding stock as soon as someone opens a basket protects a slow checkout but ties up goods in abandoned carts. Reserving only after payment risks taking money for an unavailable item. Agree on a time limit and show it to staff.

## Run this test with two browsers

- Start with one unit and no other orders. Submit both requests together.
- Confirm that exactly one hold exists. Retry the winning request and check that the count stays the same.
- Cancel the winner twice. Availability should return to one once.
- Complete the other sale. Expect zero on hand and zero reserved.
- Compare the shelf count with the sale, cancellation and release history. Record any discrepancy before adjusting the count.

Include returns in the next test. A damaged bottle may be physically present without being fit for sale.

Explore the [Spectrum Marketers operations desk](/portfolio/spectrum-marketers). Ask for this two-browser demonstration when comparing [point of sale systems](/services/point-of-sale-systems).
`,
  ),
  draft(
    "dispatch-to-proof",
    "What happens between dispatch and proof of delivery?",
    "Operations",
    "custom-business-software",
    transport,
    "mitms-checks",
    "MITMS pre-departure checks",
    "Decide who can mark a job ready for office review when the vehicle has arrived but a document is missing.",
    `
Picture a driver at the end of a route. The goods have been handed over. The person who can provide the paperwork has gone home. One “Complete” button would force the driver to choose between describing the trip accurately and keeping the office aware of the missing proof.

## Follow the handoffs

At planning time, the dispatcher needs to see which vehicle and driver can take the work. Before departure, the driver needs a short set of checks and a way to raise a problem. At delivery, the question changes again. What evidence was collected and what is still outstanding?

The [MITMS screens](/portfolio/mitms) show examples of those decisions in French. They come from different examples. The missing-document exercise here is a way to test your own process.

## Give the exception an owner

Ask the office to review a delivered job with no attachment. A useful queue would distinguish “delivered, awaiting proof” from “ready to invoice”. That adds a review step but keeps the dispatcher from chasing a driver who has already finished the trip.

- Who contacts the recipient, and when should the office follow up?
- Can a driver submit the missing document later without creating another trip?
- How does a reviewer return an unreadable image for replacement?
- What stops an incomplete record from entering the billing batch?

Take one blank delivery form to a [business software walkthrough](/services/custom-business-software). Mark every place where responsibility changes hands.
`,
  ),
  draft(
    "remote-saas-team",
    "What to ask before hiring a remote SaaS team",
    "Buying software",
    "saas-development",
    transport,
    "mitms-office",
    "Transport office overview",
    "Choose a first milestone you can reject for a clear reason. A polished dashboard alone tells you little about how accounts are separated.",
    `
Imagine commissioning a booking product. Instead of approving “account management complete”, ask for a demo with two sample companies. Invite a colleague to the first, create a booking, then sign in to the second. That booking should be absent from the list, search and downloads. Remove the colleague and check access again.

## Put the test in the agreement

Agree which browser, sample data and environment to use. Ask who fixes a failed check and how you will repeat it. A narrow milestone may show fewer screens in week one. It gives both sides a concrete definition of acceptance.

## Find out who holds the keys

- Which organisation owns the repository, domain, cloud account and billing?
- Can your technical contact inspect changes and run the project from a fresh checkout?
- Which hours overlap in both time zones? Who records decisions made outside that window?
- Which third-party components need a recurring licence?
- Can a replacement engineer restore a backup in a test environment and roll back a release?

Make the last payment milestone include a handover rehearsal. Ask someone outside the build team to deploy the documented version with fresh test credentials. Note every instruction that required a call, then update the guide and repeat.

Compare [SaaS development options](/services/saas-development) or [book a consultation](/book-consultation) with one acceptance test you want to see.
`,
  ),
  draft(
    "mobile-inquiries",
    "Your website gets visits but no inquiries",
    "Design",
    "website-development",
    bakery,
    ...shop,
    "Decide what a customer needs to tell you before you can reply. Try sending that information with one thumb and the keyboard open.",
    `
Open a service page on your phone. Imagine a buyer who wants a delivery estimate. If the only link says “Learn more”, where would you tap? Follow the route all the way to the confirmation page in a test environment.

## Try a shorter first conversation

**Before.** A form asks for a company name, phone, budget, deadline, account password and full brief before it will accept a question.

**After.** Ask “What would you like us to build?” and “Where can we reply?” Carry the service name into an editable message. Make a file optional. Leave detailed procurement questions for the reply.

Fewer fields reduce typing but can cost the team an extra email. Keep a field when it changes who replies or whether the request can be fulfilled.

## Check the entire path

1. Compare the promise in the search result with the first heading.
2. Increase text size. Check that the keyboard leaves the submit button reachable.
3. Make an email mistake. Confirm the error appears near the field and your message survives.
4. Try a slow connection. Check for one accepted inquiry even if the button is tapped twice.
5. Count accepted submissions separately from contact clicks, using consented events without message text.

Compare accepted inquiries per eligible visit over similar periods and traffic sources. A change in visitor intent can explain a difference even when the form stays the same.

Ask for a [UX review](/services/ui-ux-design) of the form, a [website review](/services/website-development) of the route or an [SEO review](/services/seo-and-digital-marketing) of the promise that brought people there.
`,
  ),
  draft(
    "offline-work",
    "Should a field app work without a signal?",
    "Operations",
    "mobile-applications",
    transport,
    "mitms-road",
    "Companion device in the MITMS presentation",
    "Decide which action must survive a lost connection before choosing between browser, desktop and mobile software.",
    `
A driver completes a checklist in a quiet yard. A clerk at a desktop edits the assigned vehicle before the phone reconnects. Should the original answers carry over? A tyre check belongs to the vehicle inspected. Applying it to the replacement would make a tidy screen and an unreliable record.

## Design the waiting state

A connected browser keeps deployment simple. A local queue helps the driver work in a dead zone but needs a clear distinction between saved on this device and accepted by the office. Give each submission a stable reference so a retry can be recognised.

## Rehearse recovery

- Save a test entry offline and reopen the application.
- Change the assignment from another device.
- Reconnect and ask a person to resolve the conflict.
- Retry after a lost acknowledgement. Look for one accepted entry.
- Check what the next user of a shared computer can see.

Use [MITMS](/portfolio/mitms) to discuss where work changes hands. Compare [mobile](/services/mobile-applications), [desktop](/services/desktop-applications) and [web applications](/services/web-applications) against the same interrupted task.
`,
  ),
  draft(
    "repair-before-automation",
    "Before automating an order feed, replay a failed order",
    "Operations",
    "api-integrations",
    distribution,
    "mitms-office",
    "Overview of an operations queue",
    "Choose who owns a failed order before connecting the shop to the warehouse. A successful checkout can still leave the packing desk empty.",
    `
Suppose the warehouse accepts a parcel request but its reply times out. A blind retry could create two parcels. Ignoring the failure could leave a paid order waiting overnight.

## Give both systems the same reference

Ask the receiving system to recognise repeat requests. Where that is impossible, check for an existing parcel before retrying. A manual review queue adds work but is often safer than automatic retries for an older system. An AI classifier can suggest a reason for failure while a named operator handles uncertain cases.

## Make recovery part of maintenance

- Test an interruption before acceptance and another just after it.
- Show staff a short reason, a last attempt time and a safe retry action.
- Compare accepted orders with dispatched parcels at close of business.
- Restore a test backup and confirm old requests stay closed.
- Name the person monitoring hosting alerts and arranging repairs after a release.

Bring a redacted example to an [integration review](/services/api-integrations). Agree on [automation rules](/services/ai-and-business-automation) and [maintenance responsibilities](/services/cloud-deployment-and-maintenance) together.
`,
  ),
  draft(
    "small-screen-identity",
    "Will your packaging still read on a phone?",
    "Design",
    "branding-and-graphic-design",
    bakery,
    ...shop,
    "Pick the smallest place your product name will appear before signing off the artwork.",
    `
Imagine vanilla and almond biscuits in matching cream boxes. On the counter the flavour sits in fine print under a large illustration. In a two-column shop grid the boxes look identical. One customer opens both items to compare them. Another may choose the wrong one.

## Test the pair together

A single large photograph is a good way to judge texture. A contact sheet is better for spotting confusion between products. Keep a consistent brand mark and change one recognisable shape or word across flavours. Colour alone can disappear in dim light.

- Export the two packs at the size used in search results.
- Cover the price and ask a reader to identify each flavour.
- Try a monochrome print and a narrow phone screen.
- Check the product title, image description and order receipt for the same spelling.
- Hand over editable artwork, crop guidelines and a small-size logo.

Compare the phone and laptop in [Bake Bazaar Mart](/portfolio/bake-bazaar-mart). Bring two neighbouring products to a [graphic design review](/services/branding-and-graphic-design) or a [product design session](/services/product-design).
`,
  ),
];
