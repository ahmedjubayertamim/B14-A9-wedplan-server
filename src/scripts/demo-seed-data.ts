import { createHash } from "node:crypto";

export type DemoUser = {
  key: string;
  role: "customer" | "vendor";
  name: string;
  email: string;
  businessName?: string;
};

export type DemoService = {
  key: string;
  vendorKey: string;
  serviceName: string;
  category: string;
  description: string;
  price: number;
  location: string;
  image: string;
  status: "Pending" | "Approved" | "Rejected";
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

export const DEMO_SEED_NAMESPACE = "wedplan-demo-v1";

export const DEMO_USERS: readonly DemoUser[] = [
  {
    key: "vendor-photo",
    role: "vendor",
    name: "Ahsan Kabir",
    email: "demo-vendor-photo@wedplan.example",
    businessName: "Frame & Film Studio",
  },
  {
    key: "vendor-venue",
    role: "vendor",
    name: "Samira Chowdhury",
    email: "demo-vendor-venue@wedplan.example",
    businessName: "Bashundhara Wedding Halls",
  },
  {
    key: "vendor-decor",
    role: "vendor",
    name: "Rafiq Hasan",
    email: "demo-vendor-decor@wedplan.example",
    businessName: "Petal & Palette",
  },
  {
    key: "vendor-catering",
    role: "vendor",
    name: "Nabila Sultana",
    email: "demo-vendor-catering@wedplan.example",
    businessName: "Shonar Bangla Catering",
  },
  {
    key: "vendor-makeup",
    role: "vendor",
    name: "Farzana Rahman",
    email: "demo-vendor-makeup@wedplan.example",
    businessName: "Glow Bridal Studio",
  },
  {
    key: "vendor-fashion",
    role: "vendor",
    name: "Mahmudul Islam",
    email: "demo-vendor-fashion@wedplan.example",
    businessName: "Nakshi Wedding Couture",
  },
  {
    key: "customer-01",
    role: "customer",
    name: "Ayesha Rahman",
    email: "demo-customer-01@wedplan.example",
  },
  {
    key: "customer-02",
    role: "customer",
    name: "Tanvir Ahmed",
    email: "demo-customer-02@wedplan.example",
  },
  {
    key: "customer-03",
    role: "customer",
    name: "Nusrat Jahan",
    email: "demo-customer-03@wedplan.example",
  },
  {
    key: "customer-04",
    role: "customer",
    name: "Farhan Mahmud",
    email: "demo-customer-04@wedplan.example",
  },
];

export const DEMO_VENDORS = DEMO_USERS.filter(
  (user) => user.role === "vendor"
);

export const DEMO_CUSTOMERS = DEMO_USERS.filter(
  (user) => user.role === "customer"
);

export const DEMO_IMAGES = [
  "https://images.unsplash.com/photo-1519741497674-611481863552?q=80&w=1200&auto=format&fit=crop",
  "https://images.unsplash.com/photo-1522673607200-164d1b6ce486?q=80&w=1200&auto=format&fit=crop",
  "https://images.unsplash.com/photo-1523438885200-e635ba2c371e?q=80&w=900&auto=format&fit=crop",
  "https://images.unsplash.com/photo-1465495976277-4387d4b0b4c6?q=80&w=900&auto=format&fit=crop",
  "https://images.unsplash.com/photo-1511285560929-80b456fea0bc?q=80&w=900&auto=format&fit=crop",
  "https://images.unsplash.com/photo-1606216794074-735e91aa2c92?q=80&w=900&auto=format&fit=crop",
] as const;

export const DEMO_SERVICES: readonly DemoService[] = [
  {
    key: "royal-wedding-photography",
    vendorKey: "vendor-photo",
    serviceName: "Royal Wedding Photography",
    category: "Photography & Videography",
    description:
      "Full-day candid and portrait coverage with two photographers, edited highlights, and a private online gallery.",
    price: 85000,
    location: "Dhanmondi, Dhaka",
    image: DEMO_IMAGES[0],
    status: "Approved",
  },
  {
    key: "cinematic-wedding-film",
    vendorKey: "vendor-photo",
    serviceName: "Cinematic Wedding Film Package",
    category: "Photography & Videography",
    description:
      "A cinematic wedding film with a highlight reel, professional audio, and coverage of the ceremony and reception.",
    price: 125000,
    location: "Gulshan, Dhaka",
    image: DEMO_IMAGES[1],
    status: "Pending",
  },
  {
    key: "candid-moments-photography",
    vendorKey: "vendor-photo",
    serviceName: "Candid Moments Photography",
    category: "Photography & Videography",
    description:
      "Natural candid photographs for intimate celebrations, delivered as a curated digital album.",
    price: 52000,
    location: "Uttara, Dhaka",
    image: DEMO_IMAGES[4],
    status: "Rejected",
  },
  {
    key: "grand-wedding-venue",
    vendorKey: "vendor-venue",
    serviceName: "Grand Wedding Venue",
    category: "Wedding Venues",
    description:
      "A decorated banquet hall with guest seating, stage setup, generator backup, and event-day coordination.",
    price: 350000,
    location: "Bashundhara, Dhaka",
    image: DEMO_IMAGES[3],
    status: "Approved",
  },
  {
    key: "lakeside-wedding-lawn",
    vendorKey: "vendor-venue",
    serviceName: "Lakeside Wedding Lawn",
    category: "Wedding Venues",
    description:
      "Open-air lawn venue for a daytime ceremony, including seating, lighting, and a covered plan for rain.",
    price: 275000,
    location: "Purbachal, Narayanganj",
    image: DEMO_IMAGES[2],
    status: "Pending",
  },
  {
    key: "heritage-convention-hall",
    vendorKey: "vendor-venue",
    serviceName: "Heritage Convention Hall",
    category: "Wedding Venues",
    description:
      "A traditional event hall with a flexible floor plan and dedicated event support staff.",
    price: 210000,
    location: "Chawkbazar, Chattogram",
    image: DEMO_IMAGES[5],
    status: "Rejected",
  },
  {
    key: "elegant-floral-decoration",
    vendorKey: "vendor-decor",
    serviceName: "Elegant Floral Decoration",
    category: "Decoration & Florist",
    description:
      "Fresh floral entrance, stage backdrop, table accents, and a coordinated color palette for the event.",
    price: 185000,
    location: "Banani, Dhaka",
    image: DEMO_IMAGES[2],
    status: "Approved",
  },
  {
    key: "luxury-stage-decoration",
    vendorKey: "vendor-decor",
    serviceName: "Luxury Wedding Stage Decoration",
    category: "Decoration & Florist",
    description:
      "A custom wedding stage with floral details, ambient lighting, and matching reception table decor.",
    price: 260000,
    location: "Sylhet Sadar, Sylhet",
    image: DEMO_IMAGES[5],
    status: "Pending",
  },
  {
    key: "garden-inspired-mandap",
    vendorKey: "vendor-decor",
    serviceName: "Garden-Inspired Mandap Decor",
    category: "Decoration & Florist",
    description:
      "A garden-inspired ceremony setting with a flower arch, aisle arrangements, and soft decorative lighting.",
    price: 115000,
    location: "Gazipur Sadar, Gazipur",
    image: DEMO_IMAGES[3],
    status: "Rejected",
  },
  {
    key: "premium-wedding-catering",
    vendorKey: "vendor-catering",
    serviceName: "Premium Wedding Catering",
    category: "Catering Services",
    description:
      "A Bengali wedding menu with staffed buffet service, tableware, and menu planning from BDT 950 per guest.",
    price: 950,
    location: "Gulshan, Dhaka",
    image: DEMO_IMAGES[4],
    status: "Approved",
  },
  {
    key: "bengali-feast-catering",
    vendorKey: "vendor-catering",
    serviceName: "Bengali Feast Catering",
    category: "Catering Services",
    description:
      "A multi-course regional menu with fresh preparation, buffet setup, and event staff from BDT 1,250 per guest.",
    price: 1250,
    location: "Agrabad, Chattogram",
    image: DEMO_IMAGES[0],
    status: "Pending",
  },
  {
    key: "dessert-and-tea-station",
    vendorKey: "vendor-catering",
    serviceName: "Signature Dessert & Tea Station",
    category: "Catering Services",
    description:
      "A staffed dessert and tea station with traditional sweets and a selection of hot drinks.",
    price: 750,
    location: "Zindabazar, Sylhet",
    image: DEMO_IMAGES[1],
    status: "Rejected",
  },
  {
    key: "bridal-makeup-styling",
    vendorKey: "vendor-makeup",
    serviceName: "Bridal Makeup & Styling",
    category: "Makeup & Styling",
    description:
      "Bridal makeup, hair styling, and a pre-event consultation using professional products.",
    price: 25000,
    location: "Bashundhara, Dhaka",
    image: DEMO_IMAGES[5],
    status: "Approved",
  },
  {
    key: "reception-glam-package",
    vendorKey: "vendor-makeup",
    serviceName: "Reception Glam Package",
    category: "Makeup & Styling",
    description:
      "A reception-ready makeup and hair package with a trial session and touch-up kit.",
    price: 35000,
    location: "Sylhet Sadar, Sylhet",
    image: DEMO_IMAGES[4],
    status: "Pending",
  },
  {
    key: "airbrush-bridal-makeup",
    vendorKey: "vendor-makeup",
    serviceName: "Airbrush Bridal Makeup",
    category: "Makeup & Styling",
    description:
      "Long-wear airbrush makeup with a natural finish, lash styling, and event-day touch-ups.",
    price: 18000,
    location: "Narayanganj Sadar, Narayanganj",
    image: DEMO_IMAGES[2],
    status: "Rejected",
  },
  {
    key: "traditional-bridal-fashion",
    vendorKey: "vendor-fashion",
    serviceName: "Traditional Bridal Fashion",
    category: "Wedding Fashion",
    description:
      "A made-to-measure traditional bridal outfit with fitting appointments and coordinated accessories.",
    price: 60000,
    location: "New Market, Dhaka",
    image: DEMO_IMAGES[3],
    status: "Approved",
  },
  {
    key: "groom-panjabi-couture",
    vendorKey: "vendor-fashion",
    serviceName: "Groom's Panjabi Couture",
    category: "Wedding Fashion",
    description:
      "A custom wedding panjabi with fabric consultation, tailoring, and final fitting.",
    price: 48000,
    location: "Sylhet Sadar, Sylhet",
    image: DEMO_IMAGES[0],
    status: "Pending",
  },
  {
    key: "bridal-party-attire",
    vendorKey: "vendor-fashion",
    serviceName: "Bridal Party Attire Collection",
    category: "Wedding Fashion",
    description:
      "Coordinated outfits for the wedding party with color consultation and individual fittings.",
    price: 38000,
    location: "Chawkbazar, Chattogram",
    image: DEMO_IMAGES[1],
    status: "Rejected",
  },
];

export const DEMO_BOOKINGS: readonly DemoBooking[] = [
  {
    key: "booking-01",
    customerKey: "customer-01",
    serviceKey: "royal-wedding-photography",
    daysFromNow: 45,
    eventLocation: "Dhanmondi, Dhaka",
    message: "We are planning a daytime reception and would like full-day coverage.",
    status: "Pending",
  },
  {
    key: "booking-02",
    customerKey: "customer-02",
    serviceKey: "grand-wedding-venue",
    daysFromNow: 60,
    eventLocation: "Bashundhara, Dhaka",
    message: "Please confirm hall availability and the included seating capacity.",
    status: "Accepted",
  },
  {
    key: "booking-03",
    customerKey: "customer-03",
    serviceKey: "elegant-floral-decoration",
    daysFromNow: 75,
    eventLocation: "Banani, Dhaka",
    message: "We would like a white and blush floral theme for our reception.",
    status: "Pending",
  },
  {
    key: "booking-04",
    customerKey: "customer-04",
    serviceKey: "premium-wedding-catering",
    daysFromNow: 90,
    eventLocation: "Gulshan, Dhaka",
    message: "Please share menu options for approximately 250 guests.",
    status: "Accepted",
  },
  {
    key: "booking-05",
    customerKey: "customer-01",
    serviceKey: "bridal-makeup-styling",
    daysFromNow: 105,
    eventLocation: "Bashundhara, Dhaka",
    message: "I would like to discuss a bridal trial and the event-day schedule.",
    status: "Rejected",
  },
  {
    key: "booking-06",
    customerKey: "customer-02",
    serviceKey: "traditional-bridal-fashion",
    daysFromNow: 120,
    eventLocation: "New Market, Dhaka",
    message: "Could we arrange a fitting consultation for a traditional outfit?",
    status: "Cancelled",
  },
  {
    key: "booking-07",
    customerKey: "customer-03",
    serviceKey: "royal-wedding-photography",
    daysFromNow: 135,
    eventLocation: "Uttara, Dhaka",
    message: "We are comparing photography dates for a smaller family ceremony.",
    status: "Cancelled",
  },
  {
    key: "booking-08",
    customerKey: "customer-04",
    serviceKey: "grand-wedding-venue",
    daysFromNow: 150,
    eventLocation: "Bashundhara, Dhaka",
    message: "Please let us know the available dates and venue setup options.",
    status: "Rejected",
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
