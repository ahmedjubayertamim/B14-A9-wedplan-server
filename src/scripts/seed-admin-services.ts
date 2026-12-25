import "dotenv/config";
import mongoose from "mongoose";
import { env } from "../config/env.js";
import { connectAuthDatabase, getAuthDatabase, closeAuthDatabase } from "../config/auth-database.js";
import { Service } from "../models/service.model.js";
import type { ServiceCategory } from "../types/service.js";

type SeedService = {
  key: string;
  serviceName: string;
  shortDescription: string;
  category: ServiceCategory;
  description: string;
  price: number;
  location: string;
  images: string[];
  isFeatured?: boolean;
};

const IMG = {
  photo1: "https://images.unsplash.com/photo-1519741497674-611481863552?q=80&w=1200&auto=format&fit=crop",
  photo2: "https://images.unsplash.com/photo-1522673607200-164d1b6ce486?q=80&w=1200&auto=format&fit=crop",
  photo3: "https://images.unsplash.com/photo-1537633552985-df8429e8048b?q=80&w=1200&auto=format&fit=crop",
  video1: "https://images.unsplash.com/photo-1511285560929-80b456fea0bc?q=80&w=1200&auto=format&fit=crop",
  venue1: "https://images.unsplash.com/photo-1465495976277-4387d4b0b4c6?q=80&w=1200&auto=format&fit=crop",
  venue2: "https://images.unsplash.com/photo-1519167758481-83f550bb49b3?q=80&w=1200&auto=format&fit=crop",
  venue3: "https://images.unsplash.com/photo-1464366400600-7168b8af9bc3?q=80&w=1200&auto=format&fit=crop",
  decor1: "https://images.unsplash.com/photo-1523438885200-e635ba2c371e?q=80&w=1200&auto=format&fit=crop",
  decor2: "https://images.unsplash.com/photo-1478146059778-26028b07395a?q=80&w=1200&auto=format&fit=crop",
  decor3: "https://images.unsplash.com/photo-1519225421980-715cb0215aed?q=80&w=1200&auto=format&fit=crop",
  food1: "https://images.unsplash.com/photo-1555244162-803834f70033?q=80&w=1200&auto=format&fit=crop",
  food2: "https://images.unsplash.com/photo-1414235077428-338989a2e8c0?q=80&w=1200&auto=format&fit=crop",
  food3: "https://images.unsplash.com/photo-1504674900247-0877df9cc836?q=80&w=1200&auto=format&fit=crop",
  makeup1: "https://images.unsplash.com/photo-1487412947147-5cebf100ffc2?q=80&w=1200&auto=format&fit=crop",
  makeup2: "https://images.unsplash.com/photo-1522337360788-8b13dee7a37e?q=80&w=1200&auto=format&fit=crop",
  makeup3: "https://images.unsplash.com/photo-1516975080664-ed2fc6a32937?q=80&w=1200&auto=format&fit=crop",
  fashion1: "https://images.unsplash.com/photo-1594552072238-b8a33785b261?q=80&w=1200&auto=format&fit=crop",
  fashion2: "https://images.unsplash.com/photo-1606800052052-a08af7148866?q=80&w=1200&auto=format&fit=crop",
  fashion3: "https://images.unsplash.com/photo-1529636798458-92182e662485?q=80&w=1200&auto=format&fit=crop",
};

const SEEDS: SeedService[] = [
  { key:"photo-dhk-classic", serviceName:"Classic Wedding Photography (Dhaka)", shortDescription:"Full-day candid + traditional coverage with edited album.", category:"Photography & Videography", description:"Capture every moment of your wedding with our full-day photography package. Includes two photographers, candid and traditional coverage, 300+ edited photos, a premium photo album, and an online gallery delivered within 10 days. Perfect for Dhaka weddings of any size.", price:45000, location:"Dhaka", images:[IMG.photo1, IMG.photo2], isFeatured:true },
  { key:"photo-ctg-cinematic", serviceName:"Cinematic Wedding Film & Photo", shortDescription:"Cinematic highlight film plus complete photo coverage.", category:"Photography & Videography", description:"A premium photo + cinema package featuring a 5-7 minute cinematic highlight film, full ceremony coverage, drone shots (venue permitting), and 400+ edited images. Our Chattogram team brings storytelling and emotion to every frame.", price:85000, location:"Chattogram", images:[IMG.video1, IMG.photo3], isFeatured:true },
  { key:"photo-sylhet-story", serviceName:"Sylhet Wedding Story Package", shortDescription:"Intimate wedding storytelling for Sylhet celebrations.", category:"Photography & Videography", description:"Designed for Sylhet weddings, this package covers mehndi, holud, and wedding day with a dedicated storyteller photographer. You receive 250+ edited photos, a highlight reel, and same-week previews for family sharing.", price:38000, location:"Sylhet", images:[IMG.photo2, IMG.photo1] },
  { key:"venue-dhk-garden", serviceName:"Royal Garden Wedding Venue", shortDescription:"Elegant garden venue with full event support.", category:"Wedding Venues", description:"Host your dream wedding at Royal Garden, a beautifully landscaped venue in Dhaka with capacity for up to 500 guests. Package includes stage setup, guest seating, ambient lighting, parking, and dedicated event coordination for a smooth celebration.", price:180000, location:"Dhaka", images:[IMG.venue1, IMG.venue3], isFeatured:true },
  { key:"venue-ctg-ballroom", serviceName:"Seaside Grand Ballroom", shortDescription:"Premium ballroom for grand Chattogram receptions.", category:"Wedding Venues", description:"Seaside Grand Ballroom offers a luxurious indoor setting for receptions and walima events in Chattogram. Features central AC, crystal lighting, bridal room, 600-guest capacity, in-house sound system, and professional venue staff.", price:220000, location:"Chattogram", images:[IMG.venue2, IMG.venue1] },
  { key:"venue-raj-community", serviceName:"Rajshahi Community Celebration Hall", shortDescription:"Affordable, spacious hall for family weddings.", category:"Wedding Venues", description:"A clean, spacious community hall in Rajshahi ideal for wedding ceremonies and receptions. Includes stage, seating for 300 guests, basic decoration frame, generator backup, and convenient parking. Great value for traditional family events.", price:75000, location:"Rajshahi", images:[IMG.venue3, IMG.venue2] },
  { key:"decor-dhk-floral", serviceName:"Elegant Floral Wedding Decor", shortDescription:"Fresh floral stage and venue styling in Dhaka.", category:"Decoration & Florist", description:"Transform your venue with our signature floral decor package. Includes wedding stage design, entrance gate, photo corner, aisle styling, and fresh seasonal flowers. Our Dhaka team customizes colors and themes to match your wedding vision.", price:65000, location:"Dhaka", images:[IMG.decor1, IMG.decor3], isFeatured:true },
  { key:"decor-khulna-stage", serviceName:"Grand Stage & Lighting Decor", shortDescription:"Dramatic stage design with premium lighting.", category:"Decoration & Florist", description:"Make your stage the centerpiece of the celebration. This package includes custom stage backdrop, LED/ambient lighting, floral accents, couple seating, and walkway decor. Serving Khulna weddings with on-time setup and teardown.", price:55000, location:"Khulna", images:[IMG.decor2, IMG.decor1] },
  { key:"decor-barisal-traditional", serviceName:"Traditional Bangladeshi Wedding Decor", shortDescription:"Colorful traditional decor for holud and wedding.", category:"Decoration & Florist", description:"Celebrate with vibrant traditional Bangladeshi decor. Perfect for gaye holud, mehndi, and wedding day. Includes marigold/floral arrangements, traditional props, stage styling, and venue accents tailored for Barisal celebrations.", price:42000, location:"Barisal", images:[IMG.decor3, IMG.decor2] },
  { key:"cater-dhk-premium", serviceName:"Premium Wedding Catering (Dhaka)", shortDescription:"Rich Bangladeshi buffet for up to 300 guests.", category:"Catering Services", description:"A crowd-pleasing premium catering package featuring kacchi biryani, chicken roast, beef rezala, fish items, salads, desserts, and beverages. Includes professional servers, buffet setup, and hygiene-first preparation for up to 300 guests in Dhaka.", price:120000, location:"Dhaka", images:[IMG.food1, IMG.food2], isFeatured:true },
  { key:"cater-ctg-seafood", serviceName:"Chattogram Coastal Wedding Feast", shortDescription:"Signature coastal menu with mezban-inspired flavors.", category:"Catering Services", description:"Delight guests with a Chattogram-inspired wedding feast. Menu highlights include mezban-style beef, sea fish fry, prawn malai, biryani, assorted bhorta, and traditional desserts. Service includes buffet arrangement and trained staff.", price:95000, location:"Chattogram", images:[IMG.food2, IMG.food3] },
  { key:"cater-sylhet-homestyle", serviceName:"Sylhet Homestyle Wedding Menu", shortDescription:"Warm homestyle favorites for intimate weddings.", category:"Catering Services", description:"A comforting Sylhet-style wedding menu with aromatic rice dishes, chicken and beef curries, seasonal vegetables, fish, chutneys, and sweets. Ideal for 150-250 guests. Includes setup, serving staff, and clean disposable/serving options.", price:70000, location:"Sylhet", images:[IMG.food3, IMG.food1] },
  { key:"makeup-dhk-bridal", serviceName:"Bridal Makeup & Styling Signature", shortDescription:"Long-lasting bridal glam with hair and draping.", category:"Makeup & Styling", description:"Look flawless on your big day with our signature bridal makeup service in Dhaka. Includes skin prep, HD/long-wear makeup, hairstyle, saree/dupatta draping, and touch-up kit guidance. Trial session available on request.", price:18000, location:"Dhaka", images:[IMG.makeup1, IMG.makeup2], isFeatured:true },
  { key:"makeup-ctg-party", serviceName:"Bridal Party Makeup Package", shortDescription:"Makeup for bride plus family members.", category:"Makeup & Styling", description:"A convenient package for the bride and close family members in Chattogram. Includes bridal makeup, two party makeovers, hairstyling, and on-location service. Uses quality products suited for long wedding events and photography.", price:28000, location:"Chattogram", images:[IMG.makeup2, IMG.makeup3] },
  { key:"makeup-raj-holud", serviceName:"Holud & Wedding Day Glow Package", shortDescription:"Soft holud look and elegant wedding-day makeover.", category:"Makeup & Styling", description:"Two-look package covering your gaye holud and wedding day. We create a fresh, natural holud look and a classic bridal finish for the main event. Includes hairstyling and basic draping, delivered at your Rajshahi venue.", price:22000, location:"Rajshahi", images:[IMG.makeup3, IMG.makeup1] },
  { key:"fashion-dhk-bridal", serviceName:"Custom Bridal Wear Collection", shortDescription:"Made-to-order bridal outfits with fittings.", category:"Wedding Fashion", description:"Discover custom bridal wear crafted for your style. Our Dhaka studio offers made-to-order lehenga, saree, and bridal sets with fabric consultation, embroidery options, and fittings. Delivery timeline and alteration support included.", price:55000, location:"Dhaka", images:[IMG.fashion1, IMG.fashion2], isFeatured:true },
  { key:"fashion-ctg-groom", serviceName:"Groom Sherwani & Styling Set", shortDescription:"Premium groom sherwani with fitting and accessories.", category:"Wedding Fashion", description:"Complete groom styling package from our Chattogram collection. Includes premium sherwani/panjabi selection, fitting, turban/pagri options, and accessory coordination. Designed for comfort, elegance, and photo-ready presence.", price:32000, location:"Chattogram", images:[IMG.fashion2, IMG.fashion3] },
  { key:"fashion-sylhet-family", serviceName:"Family Wedding Outfit Package", shortDescription:"Coordinated outfits for the wedding family.", category:"Wedding Fashion", description:"Coordinate the whole family's wedding look with ease. This package includes curated outfit selections for key family members, color/theme matching, size fittings, and delivery support in Sylhet. Ideal for holud and wedding day events.", price:48000, location:"Sylhet", images:[IMG.fashion3, IMG.fashion1] },
];

async function main() {
  await connectAuthDatabase();
  const db = getAuthDatabase();
  await mongoose.connect(env.MONGODB_URI, { dbName: env.MONGODB_DB_NAME, serverSelectionTimeoutMS: 10000 });
  await Service.init();

  const admin = await db.collection("user").findOne(
    { role: "admin", isBlocked: { $ne: true } },
    { projection: { _id: 1, name: 1, email: 1 } }
  );
  if (!admin?._id) {
    throw new Error("No active admin account found. Create an admin first (npm run admin:init). ");
  }
  const adminId = String(admin._id);

  let created = 0;
  let updated = 0;
  for (const seed of SEEDS) {
    const filter: any = { providerType: "platform", serviceName: seed.serviceName, createdBy: adminId };
    const existing = await Service.findOne(filter).exec();
    const payload = {
      vendorId: adminId,
      providerType: "platform" as const,
      createdBy: adminId,
      serviceName: seed.serviceName,
      shortDescription: seed.shortDescription,
      category: seed.category,
      description: seed.description,
      price: seed.price,
      location: seed.location,
      images: seed.images,
      status: "Approved" as const,
      isActive: true,
      isFeatured: seed.isFeatured === true,
      deletedAt: null,
    };
    if (!existing) {
      await Service.create(payload);
      created += 1;
    } else {
      existing.set(payload);
      await existing.save();
      updated += 1;
    }
  }

  const totalPlatform = await Service.countDocuments({ providerType: "platform", deletedAt: null }).exec();
  const visible = await Service.countDocuments({ status: "Approved", isActive: true, deletedAt: null }).exec();
  console.log(JSON.stringify({ ok: true, adminId, adminEmail: (admin as {email?:string}).email ?? null, created, updated, totalPlatform, visiblePublicServices: visible, seeded: SEEDS.length }, null, 2));
}

main().catch((err) => {
  console.error(err);
  process.exitCode = 1;
}).finally(async () => {
  await mongoose.disconnect().catch(() => undefined);
  await closeAuthDatabase().catch(() => undefined);
});

