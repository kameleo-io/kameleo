import { expect, test } from "../../../utils/browserFixture.ts";

test("Amazon", async ({ page }) => {
    await page.goto("https://www.amazon.com/");

    // search for a product
    const searchInput = page.locator("#twotabsearchtextbox");
    await searchInput.fill("glasses");
    await searchInput.press("Enter");
    await page.waitForSelector("h2:has-text('Results')");
    await page.waitForTimeout(2_000); // for video presentation purposes

    // click on the third product card's image
    const product = page.locator("[data-component-type='s-search-result']").nth(2);
    await product.locator("img").first().click();
    await page.waitForTimeout(2_000); // for video presentation purposes
    // add to cart
    // Prime-only offers show "Join Prime", select the regular offer to reveal "Add to cart".
    const regularPrice = page.getByRole("button", { name: /Regular Price/i });
    if (await regularPrice.isVisible()) {
        await regularPrice.click();
    }
    // fail with an explicit message when shipping is not available due to the proxy location
    await expect(
        page.getByText(/This item cannot be shipped to your selected delivery location/).first(),
        "The selected Amazon product cannot be shipped to the current delivery location",
    ).not.toBeVisible();
    await page.locator("input[value='Add to cart']").first().click();
    await page.waitForTimeout(2_000); // for video presentation purposes
    // checkout
    await page.locator("input[value='Proceed to checkout']").click();
    await page.waitForTimeout(2_000); // for video presentation purposes
});
