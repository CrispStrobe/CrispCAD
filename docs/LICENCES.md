# Licences of imported parts

CrispCAD keeps the licence of other people's parts with the bodies made from them, says what it asks for,
and puts the credits into exports. It shows what the licence's own summary says. It cannot check a claim,
and this is not legal advice.

| Licence | Import | Export |
| --- | --- | --- |
| CC0 | yes | no conditions |
| MIT, BSD, Apache, CC BY | yes | credits go with the file |
| CC BY-SA | yes | credits; share changed versions under the same licence |
| CC BY-NC, CC BY-NC-SA | after you confirm that your use is non-commercial | the same question again, and the credits record your answer |
| any -ND licence | refused: an imported model is editable, and changed versions may not be shared | |
| unknown or "all rights reserved" | refused | |

Every format carries the credits: STL in a JSON file beside it, 3MF inside its package, STEP, OBJ and LDraw
as comment lines at the top of the file. Some programs drop comments when they save the file again.

The question comes again at every export, because the use can change. Credits also cover parts that were
cut away from or joined with a body, and linked copies. Reference bodies are never exported.

Two share-alike licences, or CC BY-SA together with a part that is non-commercial only, cannot be combined in
one shared model. CrispCAD says so in the list and at export; using the model yourself is not affected.

## Where the licence comes from

- **Model library and LDraw parts:** recorded automatically, from reviewed sources.
- **kernelCAD scripts:** `meta({ license, title, author, source })`. A file that names no licence is CC BY 4.0,
  which is kernelCAD's default. A script you write in the kernelCAD workspace is your own and needs none.
- **Everything else (STL, 3MF, OBJ, STEP, OpenSCAD …):** the file rarely says. Record it yourself:
  File › Source and licence…, or the command

  ```text
  licence "Bracket" CC-BY-NC-4.0 --title "Wall bracket" --author "Ada" --source https://example.org/bracket
  licence            # what is recorded, and what it asks for
  licence "Bracket" none
  ```

Scripts and agents confirm non-commercial use with `--non-commercial` (CLI) or `nonCommercial: true`
(MCP). That is the user's decision, not the agent's.

The rules are in `packages/core/src/content-licence.ts`.
