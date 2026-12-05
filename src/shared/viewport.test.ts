import { describe, expect, it } from "vitest";
import { fitSurface } from "./viewport";
describe("floating surface placement", () => {
  it("uses available room below the anchor", () => expect(fitSurface({left:40,top:60,bottom:90},{width:200,height:120},{width:800,height:600})).toEqual({left:40,top:98}));
  it("moves a long tip above a low anchor and inside a narrow viewport", () => expect(fitSurface({left:290,top:440,bottom:480},{width:296,height:300},{width:320,height:540})).toEqual({left:12,top:132}));
  it("keeps a viewport-height tip below the top margin", () => expect(fitSurface({left:-30,top:20,bottom:40},{width:296,height:456},{width:320,height:480})).toEqual({left:12,top:12}));
});
