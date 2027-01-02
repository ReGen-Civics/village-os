import { describe, expect, it } from "vitest";
import { seatPriceChangedSentence, seatPriceIfGoingSentence, seatPriceSentence } from "./seatPriceWords";

describe("the seat price sentence", () => {
  it("names the amount and the token, in English", () => {
    expect(seatPriceSentence("en", 12, "Gratitude")).toBe("The price is 12 Gratitude.");
    expect(seatPriceSentence(undefined, 5, "credits")).toBe("The price is 5 credits.");
    expect(seatPriceSentence(null, 1, "hour")).toBe("The price is 1 hour.");
  });

  it("says the same thing in Spanish, with the village's own token name as written", () => {
    expect(seatPriceSentence("es", 12, "Gratitud")).toBe("El precio es 12 Gratitud.");
    expect(seatPriceSentence("es", 3, "créditos")).toBe("El precio es 3 créditos.");
  });

  it("speaks to the reader in usted, in every Spanish sentence", () => {
    expect(seatPriceChangedSentence("es")).toBe("El precio cambió, así que no se tomó nada. Léalo como está ahora, o vuelva a abrir esta página para verlo, y responda.");
    expect(seatPriceIfGoingSentence("es", 12, "Gratitud")).toBe("Si responde que va, el precio es 12 Gratitud.");
    for (const sentence of [seatPriceSentence("es", 4, "T"), seatPriceChangedSentence("es"), seatPriceIfGoingSentence("es", 4, "T")]) {
      expect(sentence).not.toMatch(/\b(tu|tus|ti|vas|vuelve|respondes)\b/i);
    }
  });

  it("writes a whole, non-negative amount and trims the token", () => {
    expect(seatPriceSentence("en", 7.9, "  hours ")).toBe("The price is 7 hours.");
    expect(seatPriceSentence("es", -2, "x")).toBe("El precio es 0 x.");
    expect(seatPriceSentence("en", Number.NaN, "x")).toBe("The price is 0 x.");
  });

  it("leaves no English in the Spanish and no Spanish in the English", () => {
    expect(seatPriceSentence("es", 4, "T")).not.toMatch(/\bprice\b|\bthe\b/i);
    expect(seatPriceSentence("en", 4, "T")).not.toMatch(/\bprecio\b|\bel\b/i);
  });
});
