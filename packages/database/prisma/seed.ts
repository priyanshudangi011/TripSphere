import crypto from "crypto";
import { PrismaClient } from "@prisma/client";

/**
 * Idempotent synthetic seed: 12 destinations, 40 properties (prop-01..40),
 * 2-3 room types each, demo users/roles, promotion, cancellation policy.
 * Safe to re-run: everything is upserted by stable id / unique key.
 * Requires DATABASE_URL (Postgres on 5433 per CONTRACT.md).
 */
const prisma = new PrismaClient();

function scryptHash(password: string): string {
  const salt = crypto.randomBytes(16).toString("hex");
  return `scrypt:${salt}:${crypto.scryptSync(password, salt, 64).toString("hex")}`;
}
const DESTINATIONS: [string, string, string][] = [
  ["dest-goa", "Goa", "Goa"], ["dest-jaipur", "Jaipur", "Rajasthan"], ["dest-udaipur", "Udaipur", "Rajasthan"],
  ["dest-manali", "Manali", "Himachal Pradesh"], ["dest-kerala", "Kochi (Kerala)", "Kerala"],
  ["dest-mumbai", "Mumbai", "Maharashtra"], ["dest-delhi", "New Delhi", "Delhi"],
  ["dest-bengaluru", "Bengaluru", "Karnataka"], ["dest-varanasi", "Varanasi", "Uttar Pradesh"],
  ["dest-rishikesh", "Rishikesh", "Uttarakhand"], ["dest-pondicherry", "Pondicherry", "Puducherry"],
  ["dest-andaman", "Port Blair (Andaman)", "Andaman & Nicobar"],
];
const IMAGES = [
  "https://images.unsplash.com/photo-1566073771259-6a8506099945?w=1200&q=80",
  "https://images.unsplash.com/photo-1582719508461-905c673771fd?w=1200&q=80",
  "https://images.unsplash.com/photo-1571896349842-33c89424de2d?w=1200&q=80",
  "https://images.unsplash.com/photo-1520250497591-112f2f40a3f4?w=1200&q=80",
];

async function main(): Promise<void> {
  const org = await prisma.organization.upsert({
    where: { id: "org-tripsphere-demo" },
    update: {}, create: { id: "org-tripsphere-demo", name: "TripSphere Demo (synthetic)" },
  });
  for (const [id, name, state] of DESTINATIONS) {
    await prisma.destination.upsert({
      where: { id }, update: { name, state },
      create: { id, name, state, country: "India", description: `Synthetic demo destination: ${name}.` },
    });
  }
  const amenityCodes = ["wifi", "pool", "breakfast", "parking", "spa", "gym", "restaurant", "air_conditioning"];
  for (const code of amenityCodes) {
    await prisma.amenity.upsert({ where: { code }, update: {}, create: { code, label: code.replace(/_/g, " ") } });
  }
  for (let i = 1; i <= 40; i++) {
    const dest = DESTINATIONS[(i - 1) % 12];
    const id = `prop-${String(i).padStart(2, "0")}`;
    const base = 1800 + ((i * 137) % 90) * 100;
    const data = {
      organizationId: org.id, destinationId: dest[0],
      name: `Demo Stay ${i} ${dest[1].split(" ")[0]} (synthetic)`,
      type: ["Hotel", "Resort", "Homestay", "Villa"][i % 4],
      stars: 3 + (i % 3), rating: (3.8 + (i % 11) / 10).toFixed(2),
      address: `${10 + i} Demo Road, ${dest[1]} (synthetic)`,
      description: "Synthetic demo property. Not a real listing.",
      freeCancellation: i % 3 !== 0, currency: "INR",
    };
    await prisma.property.upsert({ where: { id }, update: data, create: { id, ...data } });
    await prisma.propertyImage.upsert({
      where: { id: `img-${id}-1` }, update: { url: IMAGES[i % IMAGES.length] },
      create: { id: `img-${id}-1`, propertyId: id, url: IMAGES[i % IMAGES.length], sortOrder: 0 },
    });
    const kinds: [string, string, number, number, number, number][] = [
      ["deluxe", "Deluxe Room", 2, 28, base, 10],
      ["premium", "Premium Room", 3, 38, Math.round(base * 1.45), 6],
      ["suite", "Suite", 4, 62, Math.round(base * 2.3), 3],
    ];
    for (const [kind, name, maxGuests, sizeSqm, rate, totalRooms] of (i % 4 === 0 ? kinds.slice(0, 2) : kinds)) {
      const rtId = `rt-${id}-${kind}`;
      const rtData = { propertyId: id, name, kind, maxGuests, bedType: "Queen", sizeSqm, baseRate: rate.toFixed(2), currency: "INR", totalRooms };
      await prisma.roomType.upsert({ where: { id: rtId }, update: rtData, create: { id: rtId, ...rtData } });
    }
  }
  const roleNames = ["TRAVELER", "PROPERTY_MANAGER", "SUPPORT_AGENT", "PLATFORM_ADMIN"] as const;
  const roles = new Map<string, string>();
  for (const name of roleNames) {
    const role = await prisma.role.upsert({ where: { name }, update: {}, create: { name } });
    roles.set(name, role.id);
  }
  const demoUsers: [string, string, (typeof roleNames)[number]][] = [
    ["traveler@tripsphere.demo", "Aarav Mehta", "TRAVELER"],
    ["manager@tripsphere.demo", "Meera Kapoor", "PROPERTY_MANAGER"],
    ["support@tripsphere.demo", "Rohan Shah", "SUPPORT_AGENT"],
    ["admin@tripsphere.demo", "Priya Nair", "PLATFORM_ADMIN"],
  ];
  for (const [email, name, role] of demoUsers) {
    const user = await prisma.user.upsert({
      where: { email }, update: { name },
      create: { email, name, passwordHash: scryptHash("Demo@1234") },
    });
    await prisma.userRole.upsert({
      where: { userId_roleId: { userId: user.id, roleId: roles.get(role)! } },
      update: {}, create: { userId: user.id, roleId: roles.get(role)! },
    });
    if (role === "PROPERTY_MANAGER") {
      for (let i = 1; i <= 8; i++) {
        const propertyId = `prop-${String(i).padStart(2, "0")}`;
        await prisma.staffMembership.upsert({
          where: { userId_propertyId: { userId: user.id, propertyId } },
          update: {}, create: { userId: user.id, propertyId },
        });
      }
    }
  }
  await prisma.promotion.upsert({
    where: { code: "TRIP10" }, update: {},
    create: { code: "TRIP10", percentOff: 10, capAmount: "3000.00", currency: "INR" },
  });
  await prisma.cancellationPolicy.upsert({
    where: { name: "standard-v1" }, update: {},
    create: {
      name: "standard-v1", freeUntilDays: 7,
      tiers: [{ minDays: 3, feePercent: 25 }, { minDays: 1, feePercent: 50 }, { minDays: 0, feePercent: 100 }],
    },
  });
  console.info("Seeded 12 destinations, 40 properties, room types, demo users (synthetic).");
}

main()
  .catch((e) => { console.error(e); process.exit(1); })
  .finally(() => prisma.$disconnect());
