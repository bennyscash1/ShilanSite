import { GlassCard } from "@shilan/ui/components/card";
import { SectionHeading } from "@shilan/ui/components/section-heading";
import Image from "next/image";
import whyBg from "@/assets/images/why-bg.png";
import { whySection } from "@/content/home";

export function Why() {
  return (
    <section id="why" className="section-screen relative isolate overflow-hidden">
      {/* Section-only photo: covers the fixed hero globe behind this section. */}
      <Image
        src={whyBg}
        alt=""
        fill
        sizes="100vw"
        quality={85}
        placeholder="blur"
        className="-z-10 object-cover"
      />
      <div className="container-narrow">
        <SectionHeading tone="light">{whySection.title}</SectionHeading>
        <ul className="mx-auto mt-8 grid max-w-[1022px] gap-3 md:mt-12 md:grid-cols-2 md:gap-x-[30px] md:gap-y-[13px]">
          {whySection.cards.map((card) => (
            <li key={card.title}>
              <GlassCard className="flex h-full flex-col justify-center !border-white px-6 py-5 md:min-h-[125px] md:px-[54px] md:py-9">
                <h3 className="text-body font-bold text-gold-500">{card.title}</h3>
                <p className="text-body">{card.text}</p>
              </GlassCard>
            </li>
          ))}
        </ul>
      </div>
    </section>
  );
}
