import { afterEach, describe, expect, it } from "vitest";
import { useLanguageStore } from "../i18n";
import { localizeOrg } from "./macroOrganizations";

describe("organization localization", () => {
  afterEach(() => useLanguageStore.setState({ language: "zh-CN", manual: false }));
  it.each([ ["en", "European Union", "GDP and population"], ["ja", "欧州連合（EU）", "GDP と人口"] ] as const)("localizes participants and membership notes in %s", (language, participant, note) => {
    useLanguageStore.setState({ language, manual: true });
    const result = localizeOrg({ id: "g7", name: "七国集团", membershipNote: "中文说明", membershipNote_id: "org.membership.g7", participants: [{ id: "eu", name: "欧盟" }] });
    expect(result.participants[0].name).toBe(participant);
    expect(result.membershipNote).toContain(note);
  });
});
