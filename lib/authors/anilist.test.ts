import assert from "node:assert/strict";
import { describe, it } from "node:test";

import { chooseCandidate, describesWork, fold, nameScore, type AnilistCandidate } from "./anilist.ts";

const candidate = (id: number, names: string[], works: string[], favourites = 0): AnilistCandidate => ({ id, names, works, favourites });

describe("matching a catalogue name to an AniList character", () => {
  it("ignores accents, case and punctuation", () => {
    assert.equal(fold("Hinata Hyūga"), "hinata hyuga");
    assert.equal(fold("Miles “Tails” Prower"), "miles tails prower");
    assert.equal(fold("  Monkey D. Luffy "), "monkey d luffy");
  });

  it("scores a name by the words it shares, and fully when one name holds every word of the other", () => {
    assert.equal(nameScore("Naruto Uzumaki", ["Naruto Uzumaki"]), 1);
    assert.equal(nameScore("Monkey D. Luffy", ["Luffy Monkey"]), 0.9, "AniList puts the family name first and drops the initial");
    assert.equal(nameScore("Son Goku", ["Gokuu Son", "Goku"]), 0.9, "an alternative name counts");
    assert.ok(nameScore("Neji Hyuga", ["Neji Hyuuga"]) < 0.9, "a different romanisation is not a match by itself: a person decides");
    assert.equal(nameScore("Mario", ["Mario Minakami"]), 0.9, "which is why the work must fit too");
    assert.equal(nameScore("Zoro", []), 0);
    assert.equal(nameScore("", ["Zoro"]), 0);
  });

  it("recognises the work a description names, by its whole title or by a distinctive word", () => {
    assert.equal(describesWork("Pirate captain and protagonist of Eiichiro Oda's manga One Piece.", "ONE PIECE"), true);
    assert.equal(describesWork("fictional character from Naruto", "Naruto: Shippuden"), true);
    assert.equal(describesWork("fictional character from Bleach", "BLEACH: Thousand-Year Blood War"), true);
    assert.equal(describesWork("Edward Elric is a notable figure in Manga.", "Fullmetal Alchemist: Brotherhood"), false, "a description that names no work cannot confirm one");
    assert.equal(describesWork("fictional character in the Mario franchise", "Super Mario Brothers"), false, "a franchise word alone is not a match");
    assert.equal(describesWork("anything", ""), false);
  });

  it("chooses the character whose name and work both fit, the most loved among equals, and none otherwise", () => {
    const description = "Pirate captain and protagonist of Eiichiro Oda's manga One Piece.";
    const right = candidate(40, ["Luffy Monkey", "Monkey D. Luffy"], ["ONE PIECE"], 36000);
    const namesake = candidate(9, ["Luffy Monkey"], ["Some Other Show"], 99999);
    const stranger = candidate(5, ["Nami"], ["ONE PIECE"], 10000);
    assert.equal(chooseCandidate("Monkey D. Luffy", description, [namesake, stranger, right])?.candidate.id, 40);
    assert.equal(chooseCandidate("Monkey D. Luffy", description, [namesake, stranger]), null);
    assert.equal(chooseCandidate("Monkey D. Luffy", "Famous in Manga.", [right]), null, "no work in the description, a person decides");
    const twin = candidate(41, ["Luffy Monkey"], ["One Piece"], 100);
    assert.equal(chooseCandidate("Monkey D. Luffy", description, [twin, right])?.candidate.id, 40, "the better loved of two fits");
  });
});
