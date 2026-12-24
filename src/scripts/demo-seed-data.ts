import { createHash } from "node:crypto";

export type DemoRole = "vendor" | "customer";
export type DemoPasswordGroup = "vendor" | "customer";

export type DemoUser = {
  key: string;
  role: DemoRole;
  name: string;
  email: string;
  businessName?: string;
  image: string;
  passwordGroup: DemoPasswordGroup;
  subscriptionPlan?: "free" | "premium";
  subscriptionExpiresInDays?: number;
};

export type DemoService = {
  key: string;
  vendorKey: string;
  serviceName: string;
  category: string;
  description: string;
  price: number;
  location: string;
  images: readonly string[];
  status: "Pending" | "Approved" | "Rejected";
  isActive: boolean;
};

export type DemoBooking = {
  key: string;
  customerKey: string;
  serviceKey: string;
  daysFromNow: number;
  eventLocation: string;
  message: string;
  status: "Pending" | "Accepted" | "Rejected" | "Cancelled";
};

export const DEMO_SEED_NAMESPACE = "wedplan-demo-v2";

// Verified Unsplash wedding photography URLs (HTTP 200 GET).
const WEDDING_IMAGES = {
  couple:
    "https://images.unsplash.com/photo-1519741497674-611481863552?q=80&w=1200&auto=format&fit=crop",
  ceremony:
    "https://images.unsplash.com/photo-1522673607200-164d1b6ce486?q=80&w=1200&auto=format&fit=crop",
  rings:
    "https://images.unsplash.com/photo-1532712938310-34cb3982ef74?q=80&w=1200&auto=format&fit=crop",
  embrace:
    "https://images.unsplash.com/photo-1583939003579-730e3918a45a?q=80&w=1200&auto=format&fit=crop",
  portrait:
    "https://images.unsplash.com/photo-1545232979-8bf68ee9b1af?q=80&w=1200&auto=format&fit=crop",
  receptionTable:
    "https://images.unsplash.com/photo-1519225421980-715cb0215aed?q=80&w=1200&auto=format&fit=crop",
  bridalPair:
    "https://images.unsplash.com/photo-1520854221256-17451cc331bf?q=80&w=1200&auto=format&fit=crop",
  weddingParty:
    "https://images.unsplash.com/photo-1529636798458-92182e662485?q=80&w=1200&auto=format&fit=crop",
  venueHall:
    "https://images.unsplash.com/photo-1465495976277-4387d4b0b4c6?q=80&w=1200&auto=format&fit=crop",
  venueGarden:
    "https://images.unsplash.com/photo-1464366400600-7168b8af9bc3?q=80&w=1200&auto=format&fit=crop",
  venueLights:
    "https://images.unsplash.com/photo-1507504031003-b417219a0fde?q=80&w=1200&auto=format&fit=crop",
  venueOutdoor:
    "https://images.unsplash.com/photo-1469371670807-013ccf25f16a?q=80&w=1200&auto=format&fit=crop",
  celebration:
    "https://images.unsplash.com/photo-1511285560929-80b456fea0bc?q=80&w=1200&auto=format&fit=crop",
  vows:
    "https://images.unsplash.com/photo-1515934751635-c81c6bc9a2d8?q=80&w=1200&auto=format&fit=crop",
  floralTable:
    "https://images.unsplash.com/photo-1523438885200-e635ba2c371e?q=80&w=1200&auto=format&fit=crop",
  stageDecor:
    "https://images.unsplash.com/photo-1519167758481-83f550bb49b3?q=80&w=1200&auto=format&fit=crop",
  stringLights:
    "https://images.unsplash.com/photo-1492684223066-81342ee5ff30?q=80&w=1200&auto=format&fit=crop",
  flowers:
    "https://images.unsplash.com/photo-1490750967868-88aa4486c946?q=80&w=1200&auto=format&fit=crop",
  bouquet:
    "https://images.unsplash.com/photo-1561181286-d3fee7d55364?q=80&w=1200&auto=format&fit=crop",
  eventDecor:
    "https://images.unsplash.com/photo-1537633552985-df8429e8048b?q=80&w=1200&auto=format&fit=crop",
  dining:
    "https://images.unsplash.com/photo-1414235077428-338989a2e8c0?q=80&w=1200&auto=format&fit=crop",
  feast:
    "https://images.unsplash.com/photo-1504674900247-0877df9cc836?q=80&w=1200&auto=format&fit=crop",
  platter:
    "https://images.unsplash.com/photo-1546069901-ba9599a7e63c?q=80&w=1200&auto=format&fit=crop",
  buffet:
    "https://images.unsplash.com/photo-1592861956120-e524fc739696?q=80&w=1200&auto=format&fit=crop",
  makeup:
    "https://images.unsplash.com/photo-1487412947147-5cebf100ffc2?q=80&w=1200&auto=format&fit=crop",
  beauty:
    "https://images.unsplash.com/photo-1522335789203-aabd1fc54bc9?q=80&w=1200&auto=format&fit=crop",
  bridalLook:
    "https://images.unsplash.com/photo-1512496015851-a90fb38ba796?q=80&w=1200&auto=format&fit=crop",
  bridalDress:
    "https://images.unsplash.com/photo-1594552072238-b8a33785b261?q=80&w=1200&auto=format&fit=crop",
  couture:
    "https://images.unsplash.com/photo-1566174053879-31528523f8ae?q=80&w=1200&auto=format&fit=crop",
  gown:
    "https://images.unsplash.com/photo-1550639525-c97d455acf70?q=80&w=1200&auto=format&fit=crop",
  fashion:
    "https://images.unsplash.com/photo-1594633312681-425c7b97ccd1?q=80&w=1200&auto=format&fit=crop",
  weddingDress:
    "https://images.unsplash.com/photo-1606216794074-735e91aa2c92?q=80&w=1200&auto=format&fit=crop",
} as const;

// Verified Unsplash portrait URLs (HTTP 200 GET).
const PORTRAITS = {
  man1: "https://images.unsplash.com/photo-1507003211169-0a1dd7228f2d?q=80&w=256&h=256&fit=crop&crop=faces",
  woman1: "https://images.unsplash.com/photo-1494790108377-be9c29b29330?q=80&w=256&h=256&fit=crop&crop=faces",
  man2: "https://images.unsplash.com/photo-1500648767791-00dcc994a43e?q=80&w=256&h=256&fit=crop&crop=faces",
  woman2: "https://images.unsplash.com/photo-1534528741775-53994a69daeb?q=80&w=256&h=256&fit=crop&crop=faces",
  woman3: "https://images.unsplash.com/photo-1531123897727-8f129e1688ce?q=80&w=256&h=256&fit=crop&crop=faces",
  woman4: "https://images.unsplash.com/photo-1517841905240-472988babdf9?q=80&w=256&h=256&fit=crop&crop=faces",
  man3: "https://images.unsplash.com/photo-1506794778202-cad84cf45f1d?q=80&w=256&h=256&fit=crop&crop=faces",
  woman5: "https://images.unsplash.com/photo-1544005313-94ddf0286df2?q=80&w=256&h=256&fit=crop&crop=faces",
  man4: "https://images.unsplash.com/photo-1547425260-76bcadfb4f2c?q=80&w=256&h=256&fit=crop&crop=faces",
  woman6: "https://images.unsplash.com/photo-1551836022-d5d88e9218df?q=80&w=256&h=256&fit=crop&crop=faces",
  woman7: "https://images.unsplash.com/photo-1524504388940-b1c1722653e1?q=80&w=256&h=256&fit=crop&crop=faces",
  man5: "https://images.unsplash.com/photo-1506277886164-e25aa3f4ef7f?q=80&w=256&h=256&fit=crop&crop=faces",
} as const;

export const DEMO_USERS: readonly DemoUser[] = [
  // Six wedding businesses (Premium: Royal Moments, Grand Palace).
  {
    key: "vendor-1",
    role: "vendor",
    name: "Arif Hossain",
    email: "vendor1@wedplan.demo",
    businessName: "Royal Moments Photography",
    image: PORTRAITS.man3,
    passwordGroup: "vendor",
    subscriptionPlan: "premium",
    subscriptionExpiresInDays: 120,
  },
  {
    key: "vendor-2",
    role: "vendor",
    name: "Nusrat Farzana",
    email: "vendor2@wedplan.demo",
    businessName: "Dream Wedding Decor",
    image: PORTRAITS.woman2,
    passwordGroup: "vendor",
    subscriptionPlan: "free",
  },
  {
    key: "vendor-3",
    role: "vendor",
    name: "Kamrul Hasan",
    email: "vendor3@wedplan.demo",
    businessName: "Grand Palace Convention Hall",
    image: PORTRAITS.man4,
    passwordGroup: "vendor",
    subscriptionPlan: "premium",
    subscriptionExpiresInDays: 90,
  },
  {
    key: "vendor-4",
    role: "vendor",
    name: "Sharmin Akter",
    email: "vendor4@wedplan.demo",
    businessName: "Taste of Tradition Catering",
    image: PORTRAITS.woman3,
    passwordGroup: "vendor",
    subscriptionPlan: "free",
  },
  {
    key: "vendor-5",
    role: "vendor",
    name: "Tasnim Rahman",
    email: "vendor5@wedplan.demo",
    businessName: "Glamour Bridal Studio",
    image: PORTRAITS.woman4,
    passwordGroup: "vendor",
    subscriptionPlan: "free",
  },
  {
    key: "vendor-6",
    role: "vendor",
    name: "Mahin Chowdhury",
    email: "vendor6@wedplan.demo",
    businessName: "Jamdani Heritage Bridal",
    image: PORTRAITS.man5,
    passwordGroup: "vendor",
    subscriptionPlan: "free",
  },
  // Eight customer accounts.
  {
    key: "customer-1",
    role: "customer",
    name: "Ayesha Rahman",
    email: "customer1@wedplan.demo",
    image: PORTRAITS.woman5,
    passwordGroup: "customer",
  },
  {
    key: "customer-2",
    role: "customer",
    name: "Tanvir Ahmed",
    email: "customer2@wedplan.demo",
    image: PORTRAITS.man5,
    passwordGroup: "customer",
  },
  {
    key: "customer-3",
    role: "customer",
    name: "Nusrat Jahan",
    email: "customer3@wedplan.demo",
    image: PORTRAITS.woman6,
    passwordGroup: "customer",
  },
  {
    key: "customer-4",
    role: "customer",
    name: "Farhan Mahmud",
    email: "customer4@wedplan.demo",
    image: PORTRAITS.man1,
    passwordGroup: "customer",
  },
  {
    key: "customer-5",
    role: "customer",
    name: "Sadia Islam",
    email: "customer5@wedplan.demo",
    image: PORTRAITS.woman7,
    passwordGroup: "customer",
  },
  {
    key: "customer-6",
    role: "customer",
    name: "Rakibul Hasan",
    email: "customer6@wedplan.demo",
    image: PORTRAITS.man2,
    passwordGroup: "customer",
  },
  {
    key: "customer-7",
    role: "customer",
    name: "Mehjabin Sultana",
    email: "customer7@wedplan.demo",
    image: PORTRAITS.woman1,
    passwordGroup: "customer",
  },
  {
    key: "customer-8",
    role: "customer",
    name: "Imran Chowdhury",
    email: "customer8@wedplan.demo",
    image: PORTRAITS.man3,
    passwordGroup: "customer",
  },
];

export const DEMO_VENDORS = DEMO_USERS.filter((user) => user.role === "vendor");
export const DEMO_CUSTOMERS = DEMO_USERS.filter((user) => user.role === "customer");

export const DEMO_SERVICES: readonly DemoService[] = [
  // Royal Moments Photography (Premium): 5 active approved + 1 pending.
  {
    key: "royal-wedding-photography",
    vendorKey: "vendor-1",
    serviceName: "Royal Wedding Photography",
    category: "Photography & Videography",
    description:
      "Full-day candid and traditional coverage by two photographers, 400 edited images, and a private online gallery for your Dhaka wedding.",
    price: 85000,
    location: "Dhanmondi, Dhaka",
    images: [WEDDING_IMAGES.couple, WEDDING_IMAGES.ceremony],
    status: "Approved",
    isActive: true,
  },
  {
    key: "cinematic-wedding-film",
    vendorKey: "vendor-1",
    serviceName: "Cinematic Wedding Film Package",
    category: "Photography & Videography",
    description:
      "A 5-minute cinematic wedding film with drone shots, professional audio, color grading, and a same-week highlight reel.",
    price: 145000,
    location: "Gulshan, Dhaka",
    images: [WEDDING_IMAGES.rings, WEDDING_IMAGES.embrace],
    status: "Approved",
    isActive: true,
  },
  {
    key: "prewedding-couple-shoot",
    vendorKey: "vendor-1",
    serviceName: "Pre-Wedding Couple Shoot",
    category: "Photography & Videography",
    description:
      "A relaxed outdoor couple session with styling guidance, two locations, and 60 retouched photographs delivered digitally.",
    price: 32000,
    location: "Purbachal, Narayanganj",
    images: [WEDDING_IMAGES.portrait, WEDDING_IMAGES.bridalPair],
    status: "Approved",
    isActive: true,
  },
  {
    key: "walima-reception-coverage",
    vendorKey: "vendor-1",
    serviceName: "Walima Reception Coverage",
    category: "Photography & Videography",
    description:
      "Evening reception photography and short reel coverage with dedicated lighting for indoor banquet halls.",
    price: 58000,
    location: "Banani, Dhaka",
    images: [WEDDING_IMAGES.receptionTable, WEDDING_IMAGES.celebration],
    status: "Approved",
    isActive: true,
  },
  {
    key: "drone-aerial-reels",
    vendorKey: "vendor-1",
    serviceName: "Drone & Aerial Wedding Reels",
    category: "Photography & Videography",
    description:
      "Licensed aerial videography for outdoor marriage lawns and baraat processions, delivered as vertical social reels.",
    price: 42000,
    location: "Gazipur Sadar, Gazipur",
    images: [WEDDING_IMAGES.weddingParty, WEDDING_IMAGES.vows],
    status: "Approved",
    isActive: true,
  },
  {
    key: "destination-wedding-documentation",
    vendorKey: "vendor-1",
    serviceName: "Destination Wedding Documentation",
    category: "Photography & Videography",
    description:
      "Two-day multi-event coverage for destination weddings in Sylhet or Chattogram, including a premium photo album.",
    price: 220000,
    location: "Sylhet Sadar, Sylhet",
    images: [WEDDING_IMAGES.ceremony, WEDDING_IMAGES.couple],
    status: "Pending",
    isActive: true,
  },

  // Dream Wedding Decor (Free): 3 active approved + 1 inactive + 1 pending + 1 rejected.
  {
    key: "grand-floral-stage-decor",
    vendorKey: "vendor-2",
    serviceName: "Grand Floral Stage Decor",
    category: "Decoration & Florist",
    description:
      "A full wedding stage with fresh roses, orchids, backdrop panels, aisle florals, and coordinated guest-table centerpieces.",
    price: 185000,
    location: "Banani, Dhaka",
    images: [WEDDING_IMAGES.stageDecor, WEDDING_IMAGES.floralTable],
    status: "Approved",
    isActive: true,
  },
  {
    key: "blush-ivory-mandap",
    vendorKey: "vendor-2",
    serviceName: "Blush & Ivory Mandap",
    category: "Decoration & Florist",
    description:
      "An elegant ceremony mandap in blush and ivory with floral arches, draped fabric, and soft warm lighting.",
    price: 125000,
    location: "Uttara, Dhaka",
    images: [WEDDING_IMAGES.flowers, WEDDING_IMAGES.bouquet],
    status: "Approved",
    isActive: true,
  },
  {
    key: "fairy-light-reception-ambience",
    vendorKey: "vendor-2",
    serviceName: "Fairy-Light Reception Ambience",
    category: "Decoration & Florist",
    description:
      "Warm fairy-light canopies, entrance decor, and table accents for an intimate evening reception.",
    price: 78000,
    location: "Mirpur, Dhaka",
    images: [WEDDING_IMAGES.stringLights, WEDDING_IMAGES.eventDecor],
    status: "Approved",
    isActive: true,
  },
  {
    key: "royal-entry-arch",
    vendorKey: "vendor-2",
    serviceName: "Royal Entry Arch & Aisle",
    category: "Decoration & Florist",
    description:
      "A grand floral entry arch with red carpet aisle and matching welcome signage (currently paused for maintenance).",
    price: 92000,
    location: "Gazipur Sadar, Gazipur",
    images: [WEDDING_IMAGES.eventDecor, WEDDING_IMAGES.flowers],
    status: "Approved",
    isActive: false,
  },
  {
    key: "minimalist-mehendi-decor",
    vendorKey: "vendor-2",
    serviceName: "Minimalist Mehendi Decor",
    category: "Decoration & Florist",
    description:
      "A light, colorful mehendi setup with marigold garlands, floor cushions, and handcrafted signage.",
    price: 55000,
    location: "Narayanganj Sadar, Narayanganj",
    images: [WEDDING_IMAGES.bouquet, WEDDING_IMAGES.floralTable],
    status: "Pending",
    isActive: true,
  },
  {
    key: "crystal-chandelier-setup",
    vendorKey: "vendor-2",
    serviceName: "Luxe Crystal Chandelier Setup",
    category: "Decoration & Florist",
    description:
      "Crystal chandelier hanging arrangements with mirrored table runners for a ballroom reception.",
    price: 195000,
    location: "Gulshan, Dhaka",
    images: [WEDDING_IMAGES.stageDecor, WEDDING_IMAGES.stringLights],
    status: "Rejected",
    isActive: true,
  },

  // Grand Palace Convention Hall (Premium): 5 active approved + 1 pending.
  {
    key: "grand-palace-ballroom",
    vendorKey: "vendor-3",
    serviceName: "Grand Palace Ballroom",
    category: "Wedding Venues",
    description:
      "An air-conditioned 800-guest ballroom with a raised stage, bridal suite, power backup, and in-house event coordination.",
    price: 380000,
    location: "Bashundhara, Dhaka",
    images: [WEDDING_IMAGES.venueHall, WEDDING_IMAGES.receptionTable],
    status: "Approved",
    isActive: true,
  },
  {
    key: "purbachal-lakeside-lawn",
    vendorKey: "vendor-3",
    serviceName: "Purbachal Lakeside Lawn",
    category: "Wedding Venues",
    description:
      "A scenic lakeside marriage lawn with covered seating for 600 guests, stage lighting, and a rain-ready canopy.",
    price: 275000,
    location: "Purbachal, Narayanganj",
    images: [WEDDING_IMAGES.venueOutdoor, WEDDING_IMAGES.venueGarden],
    status: "Approved",
    isActive: true,
  },
  {
    key: "rooftop-terrace-ceremony",
    vendorKey: "vendor-3",
    serviceName: "Rooftop Terrace Ceremony",
    category: "Wedding Venues",
    description:
      "An intimate rooftop venue for nikah and small receptions with panoramic city views and flexible seating.",
    price: 145000,
    location: "Gulshan, Dhaka",
    images: [WEDDING_IMAGES.venueLights, WEDDING_IMAGES.vows],
    status: "Approved",
    isActive: true,
  },
  {
    key: "intimate-walima-hall",
    vendorKey: "vendor-3",
    serviceName: "Intimate Walima Hall",
    category: "Wedding Venues",
    description:
      "A 250-guest hall optimized for walima receptions, including buffet area, stage, and dedicated parking.",
    price: 165000,
    location: "Chattogram Sadar, Chattogram",
    images: [WEDDING_IMAGES.venueHall, WEDDING_IMAGES.celebration],
    status: "Approved",
    isActive: true,
  },
  {
    key: "heritage-courtyard-venue",
    vendorKey: "vendor-3",
    serviceName: "Heritage Courtyard Venue",
    category: "Wedding Venues",
    description:
      "A traditional courtyard venue with decorative arches, ideal for mehendi and daytime family ceremonies.",
    price: 210000,
    location: "Zindabazar, Sylhet",
    images: [WEDDING_IMAGES.venueGarden, WEDDING_IMAGES.ceremony],
    status: "Approved",
    isActive: true,
  },
  {
    key: "riverside-marquee-tent",
    vendorKey: "vendor-3",
    serviceName: "Riverside Marquee Tent",
    category: "Wedding Venues",
    description:
      "A climate-controlled riverside marquee setup with carpeted flooring and custom entrance decor.",
    price: 320000,
    location: "Rajshahi Sadar, Rajshahi",
    images: [WEDDING_IMAGES.venueOutdoor, WEDDING_IMAGES.venueLights],
    status: "Pending",
    isActive: true,
  },

  // Taste of Tradition Catering (Free): 3 active approved + 1 inactive + 1 pending + 1 rejected.
  {
    key: "royal-bengali-wedding-feast",
    vendorKey: "vendor-4",
    serviceName: "Royal Bengali Wedding Feast",
    category: "Catering Services",
    description:
      "A traditional Bengali wedding menu with biryani, mutton curry, fish preparations, and Mishti from BDT 1,150 per guest.",
    price: 1150,
    location: "Gulshan, Dhaka",
    images: [WEDDING_IMAGES.feast, WEDDING_IMAGES.buffet],
    status: "Approved",
    isActive: true,
  },
  {
    key: "mughlai-reception-buffet",
    vendorKey: "vendor-4",
    serviceName: "Mughlai Reception Buffet",
    category: "Catering Services",
    description:
      "Mughlai kebabs, korma, naan, and live tandoor stations with uniformed buffet staff from BDT 1,450 per guest.",
    price: 1450,
    location: "Agrabad, Chattogram",
    images: [WEDDING_IMAGES.dining, WEDDING_IMAGES.platter],
    status: "Approved",
    isActive: true,
  },
  {
    key: "mishti-tea-station",
    vendorKey: "vendor-4",
    serviceName: "Traditional Mishti & Tea Station",
    category: "Catering Services",
    description:
      "A staffed dessert counter featuring puffed sandesh, roshogolla, kheer, and freshly brewed tea from BDT 650 per guest.",
    price: 650,
    location: "Zindabazar, Sylhet",
    images: [WEDDING_IMAGES.platter, WEDDING_IMAGES.buffet],
    status: "Approved",
    isActive: true,
  },
  {
    key: "seafood-grill-counter",
    vendorKey: "vendor-4",
    serviceName: "Seafood Special Grill Counter",
    category: "Catering Services",
    description:
      "Live prawn, fish, and squid grilling station for coastal wedding receptions (temporarily unavailable).",
    price: 1800,
    location: "Chattogram Sadar, Chattogram",
    images: [WEDDING_IMAGES.feast, WEDDING_IMAGES.dining],
    status: "Approved",
    isActive: false,
  },
  {
    key: "halal-wedding-bbq-package",
    vendorKey: "vendor-4",
    serviceName: "Halal Wedding BBQ Package",
    category: "Catering Services",
    description:
      "Certified halal chicken and beef BBQ with live skewer stations, salads, and mocktails from BDT 1,300 per guest.",
    price: 1300,
    location: "Uttara, Dhaka",
    images: [WEDDING_IMAGES.buffet, WEDDING_IMAGES.feast],
    status: "Pending",
    isActive: true,
  },
  {
    key: "street-food-live-counter",
    vendorKey: "vendor-4",
    serviceName: "Street Food Live Counter",
    category: "Catering Services",
    description:
      "Interactive jhalmuri, chaat, and fuchka stations for casual mehendi gatherings from BDT 550 per guest.",
    price: 550,
    location: "Dhanmondi, Dhaka",
    images: [WEDDING_IMAGES.platter, WEDDING_IMAGES.dining],
    status: "Rejected",
    isActive: true,
  },

  // Glamour Bridal Studio (Free): 2 active approved + 1 inactive + 1 pending + 1 rejected
  // across Makeup & Styling and Wedding Fashion.
  {
    key: "signature-bridal-makeup",
    vendorKey: "vendor-5",
    serviceName: "Signature Bridal Makeup & Styling",
    category: "Makeup & Styling",
    description:
      "Bridal makeup, hair styling, draping, and a pre-event trial using long-wear professional products.",
    price: 28000,
    location: "Bashundhara, Dhaka",
    images: [WEDDING_IMAGES.makeup, WEDDING_IMAGES.bridalLook],
    status: "Approved",
    isActive: true,
  },
  {
    key: "reception-glam-hair",
    vendorKey: "vendor-5",
    serviceName: "Reception Glam & Hair",
    category: "Makeup & Styling",
    description:
      "Evening reception makeup with soft glam eyes, hair styling, and an event-day touch-up kit.",
    price: 22000,
    location: "Sylhet Sadar, Sylhet",
    images: [WEDDING_IMAGES.beauty, WEDDING_IMAGES.makeup],
    status: "Approved",
    isActive: true,
  },
  {
    key: "traditional-bridal-couture",
    vendorKey: "vendor-6",
    serviceName: "Traditional Bridal Couture",
    category: "Wedding Fashion",
    description:
      "Made-to-measure bridal lehenga or saree with zari embroidery, fittings, and matching dupatta (paused).",
    price: 95000,
    location: "New Market, Dhaka",
    images: [WEDDING_IMAGES.bridalDress, WEDDING_IMAGES.couture],
    status: "Approved",
    isActive: false,
  },
  {
    key: "groom-grooming-styling",
    vendorKey: "vendor-5",
    serviceName: "Groom Grooming & Styling",
    category: "Makeup & Styling",
    description:
      "Groom hair styling, light makeup, and panjabi steaming for the ceremony and reception.",
    price: 12000,
    location: "Gulshan, Dhaka",
    images: [WEDDING_IMAGES.beauty, WEDDING_IMAGES.bridalLook],
    status: "Pending",
    isActive: true,
  },
  {
    key: "bridal-party-attire",
    vendorKey: "vendor-6",
    serviceName: "Bridal Party Attire Collection",
    category: "Wedding Fashion",
    description:
      "Coordinated outfits for sisters and bridesmaids with color consultation and individual fittings.",
    price: 42000,
    location: "Chawkbazar, Chattogram",
    images: [WEDDING_IMAGES.gown, WEDDING_IMAGES.fashion],
    status: "Rejected",
    isActive: true,
  },
];

export const DEMO_BOOKINGS: readonly DemoBooking[] = [
  {
    key: "booking-01",
    customerKey: "customer-1",
    serviceKey: "royal-wedding-photography",
    daysFromNow: 42,
    eventLocation: "Dhanmondi, Dhaka",
    message: "We are planning a daytime reception and would like full-day photography coverage.",
    status: "Pending",
  },
  {
    key: "booking-02",
    customerKey: "customer-1",
    serviceKey: "grand-palace-ballroom",
    daysFromNow: 56,
    eventLocation: "Bashundhara, Dhaka",
    message: "Please confirm ballroom availability and the included seating capacity.",
    status: "Accepted",
  },
  {
    key: "booking-03",
    customerKey: "customer-1",
    serviceKey: "signature-bridal-makeup",
    daysFromNow: 70,
    eventLocation: "Bashundhara, Dhaka",
    message: "I would like to schedule a bridal makeup trial two weeks before the wedding.",
    status: "Rejected",
  },
  {
    key: "booking-04",
    customerKey: "customer-2",
    serviceKey: "grand-floral-stage-decor",
    daysFromNow: 45,
    eventLocation: "Banani, Dhaka",
    message: "We prefer a blush and ivory floral theme with matching table centerpieces.",
    status: "Pending",
  },
  {
    key: "booking-05",
    customerKey: "customer-2",
    serviceKey: "royal-bengali-wedding-feast",
    daysFromNow: 60,
    eventLocation: "Gulshan, Dhaka",
    message: "Please share a tasting menu for approximately 300 guests.",
    status: "Accepted",
  },
  {
    key: "booking-06",
    customerKey: "customer-2",
    serviceKey: "cinematic-wedding-film",
    daysFromNow: 84,
    eventLocation: "Gulshan, Dhaka",
    message: "Could you include drone coverage of our baraat procession?",
    status: "Cancelled",
  },
  {
    key: "booking-07",
    customerKey: "customer-3",
    serviceKey: "purbachal-lakeside-lawn",
    daysFromNow: 50,
    eventLocation: "Purbachal, Narayanganj",
    message: "We would like to check the rain canopy and guest parking arrangements.",
    status: "Pending",
  },
  {
    key: "booking-08",
    customerKey: "customer-3",
    serviceKey: "blush-ivory-mandap",
    daysFromNow: 65,
    eventLocation: "Uttara, Dhaka",
    message: "Please share photos of previous mandap setups in a similar color palette.",
    status: "Accepted",
  },
  {
    key: "booking-09",
    customerKey: "customer-3",
    serviceKey: "mishti-tea-station",
    daysFromNow: 95,
    eventLocation: "Zindabazar, Sylhet",
    message: "Can the dessert station stay open until midnight for our walima?",
    status: "Pending",
  },
  {
    key: "booking-10",
    customerKey: "customer-4",
    serviceKey: "mughlai-reception-buffet",
    daysFromNow: 48,
    eventLocation: "Agrabad, Chattogram",
    message: "We expect around 220 guests and would like a live tandoor station.",
    status: "Pending",
  },
  {
    key: "booking-11",
    customerKey: "customer-4",
    serviceKey: "prewedding-couple-shoot",
    daysFromNow: 75,
    eventLocation: "Purbachal, Narayanganj",
    message: "We would love a sunset session at two outdoor locations.",
    status: "Accepted",
  },
  {
    key: "booking-12",
    customerKey: "customer-4",
    serviceKey: "rooftop-terrace-ceremony",
    daysFromNow: 110,
    eventLocation: "Gulshan, Dhaka",
    message: "Please confirm the maximum guest count for a rooftop nikah.",
    status: "Rejected",
  },
  {
    key: "booking-13",
    customerKey: "customer-5",
    serviceKey: "signature-bridal-makeup",
    daysFromNow: 52,
    eventLocation: "Bashundhara, Dhaka",
    message: "Looking for a natural bridal look with a trial session included.",
    status: "Pending",
  },
  {
    key: "booking-14",
    customerKey: "customer-5",
    serviceKey: "grand-floral-stage-decor",
    daysFromNow: 68,
    eventLocation: "Banani, Dhaka",
    message: "We would like fresh white roses and a matching aisle arrangement.",
    status: "Cancelled",
  },
  {
    key: "booking-15",
    customerKey: "customer-6",
    serviceKey: "walima-reception-coverage",
    daysFromNow: 58,
    eventLocation: "Banani, Dhaka",
    message: "Please confirm coverage of the entire evening walima program.",
    status: "Accepted",
  },
  {
    key: "booking-16",
    customerKey: "customer-6",
    serviceKey: "intimate-walima-hall",
    daysFromNow: 88,
    eventLocation: "Chattogram Sadar, Chattogram",
    message: "We are hosting a 200-guest walima and need the buffet area setup.",
    status: "Pending",
  },
  {
    key: "booking-17",
    customerKey: "customer-7",
    serviceKey: "reception-glam-hair",
    daysFromNow: 62,
    eventLocation: "Sylhet Sadar, Sylhet",
    message: "Could you share availability for a reception glam session in Sylhet?",
    status: "Rejected",
  },
  {
    key: "booking-18",
    customerKey: "customer-8",
    serviceKey: "fairy-light-reception-ambience",
    daysFromNow: 72,
    eventLocation: "Mirpur, Dhaka",
    message: "We would like warm fairy lights for a small family reception.",
    status: "Pending",
  },
];

export const demoSeedObjectId = (
  kind: "service" | "booking",
  key: string
): string =>
  createHash("sha256")
    .update(`${DEMO_SEED_NAMESPACE}:${kind}:${key}`)
    .digest("hex")
    .slice(0, 24);

export const demoActiveServiceCount = (vendorKey: string): number =>
  DEMO_SERVICES.filter(
    (service) =>
      service.vendorKey === vendorKey &&
      service.status === "Approved" &&
      service.isActive
  ).length;
