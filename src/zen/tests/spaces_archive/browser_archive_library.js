/* Any copyright is dedicated to the Public Domain.
   https://creativecommons.org/publicdomain/zero/1.0/ */

"use strict";

async function openSpacesSection() {
  document.getElementById("cmd_zenManageWorkspaces").doCommand();
  const Library = customElements.get("zen-library");
  const library = document.querySelector("zen-library");
  await TestUtils.waitForCondition(
    () =>
      Library.libraryProgress === 1 && !library.hasAttribute("transitioning"),
    "the library settles open"
  );
  const section = document.querySelector("zen-library-spaces-section");
  await section.updateComplete;
  return section;
}

async function closeLibrary() {
  const Library = customElements.get("zen-library");
  if (!Library.isLibraryOpen) {
    return;
  }
  Library.toggle();
  await TestUtils.waitForCondition(
    () => !Library.isLibraryOpen && Library.libraryProgress === 0,
    "the library settles closed"
  );
}

add_task(async function test_library_lists_and_restores_archived() {
  const [first, second] = await createTestSpaces(2);
  await gZenWorkspaces.archiveWorkspace(second.uuid);
  const section = await openSpacesSection();

  ok(
    !section.querySelector(`.zen-library-space[data-uuid="${second.uuid}"]`),
    "Archived space has no card"
  );
  const entry = section.querySelector(
    `.zen-library-archived-space[data-uuid="${second.uuid}"]`
  );
  ok(
    BrowserTestUtils.isVisible(entry),
    "Archived space is listed under Archived"
  );

  const restore = entry.querySelector(".zen-library-archived-space-restore");
  const remove = entry.querySelector(".zen-library-archived-space-delete");
  await document.l10n.translateElements([restore, remove]);
  for (const button of [restore, remove]) {
    ok(
      button.getAttribute("aria-label")?.includes(second.name),
      "The accessible name identifies the archived space"
    );
  }

  await SpecialPowers.pushPrefEnv({ set: [["accessibility.tabfocus", 7]] });
  restore.focus();
  is(document.activeElement, restore, "Restore takes focus");
  EventUtils.synthesizeKey("KEY_Tab");
  is(document.activeElement, remove, "Tab moves to Delete");
  EventUtils.synthesizeKey("KEY_Tab", { shiftKey: true });
  is(document.activeElement, restore, "Shift+Tab returns to Restore");
  await SpecialPowers.popPrefEnv();

  EventUtils.synthesizeKey("KEY_Enter");
  await TestUtils.waitForCondition(
    () => gZenWorkspaces.activeWorkspace === second.uuid,
    "Enter restores the space and switches to it"
  );
  await section.updateComplete;
  ok(
    section.querySelector(`.zen-library-space[data-uuid="${second.uuid}"]`),
    "Restored space has a card again"
  );
  ok(
    !section.querySelector(".zen-library-archived-spaces"),
    "Archived area is gone once empty"
  );

  await closeLibrary();
  await gZenWorkspaces.changeWorkspace(first);
});

add_task(async function test_library_delete_asks_first() {
  const [, second] = await createTestSpaces(2);
  await gZenWorkspaces.archiveWorkspace(second.uuid);
  const section = await openSpacesSection();

  // XPCOM service methods can't be stubbed in place, so swap the service.
  const original = Services.prompt;
  let confirmCalls = 0;
  Services.prompt = {
    QueryInterface: ChromeUtils.generateQI([Ci.nsIPromptService]),
    confirm() {
      confirmCalls++;
      return confirmCalls === 2;
    },
  };
  try {
    const remove = section.querySelector(
      `.zen-library-archived-space[data-uuid="${second.uuid}"] .zen-library-archived-space-delete`
    );
    remove.focus();
    is(document.activeElement, remove, "Delete takes focus");
    EventUtils.synthesizeKey(" ");
    await TestUtils.waitForCondition(
      () => confirmCalls === 1,
      "Space prompts for confirmation"
    );
    ok(
      gZenWorkspaces.isWorkspaceArchived(
        gZenWorkspaces.getWorkspaceFromId(second.uuid)
      ),
      "Cancel keeps the space archived"
    );

    remove.click();
    await TestUtils.waitForCondition(
      () => !gZenWorkspaces.getWorkspaceFromId(second.uuid),
      "Confirmed delete removes the space"
    );
  } finally {
    Services.prompt = original;
  }
  is(confirmCalls, 2, "Each delete attempt asks once");

  await closeLibrary();
});
