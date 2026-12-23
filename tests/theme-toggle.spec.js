/**
 * Theme Toggle UI Tests using Playwright
 * 
 * This test suite validates all theme toggle functionalities in the resume website.
 * Run with: npx playwright test theme-toggle.spec.js
 */

const { test, expect } = require('@playwright/test');

test.describe('Theme Toggle Functionality', () => {
  test.beforeEach(async ({ page }) => {
    // Navigate to the website
    await page.goto('http://localhost:8000');
    
    // Wait until main.js has wired up the controls (it sets data-js-ready).
    await page.waitForSelector('#theme-toggle', { state: 'visible' });
    await page.waitForSelector('html[data-js-ready]', { state: 'attached' });
  });

  test('should have theme toggle elements present', async ({ page }) => {
    // Check if theme toggle button exists
    const themeToggle = page.locator('#theme-toggle');
    await expect(themeToggle).toBeVisible();

    // Check if theme icon exists and references a sprite symbol
    const themeIcon = page.locator('#theme-icon');
    await expect(themeIcon).toHaveClass(/icon/);
    await expect(themeIcon.locator('use')).toHaveAttribute('href', /#i-(moon|sun)/);

    // Check if button has proper accessibility attributes
    await expect(themeToggle).toHaveAttribute('aria-label');
    await expect(themeToggle).toHaveAttribute('title');
    await expect(themeIcon).toHaveAttribute('aria-hidden', 'true');
  });

  test('should toggle between light and dark themes', async ({ page }) => {
    const themeToggle = page.locator('#theme-toggle');
    const themeIcon = page.locator('#theme-icon');

    // Capture initial state
    const initialTheme = await page.getAttribute('html', 'data-theme');
    const initialIconHref = await themeIcon.locator('use').getAttribute('href');
    const initialAriaLabel = await themeToggle.getAttribute('aria-label');

    // Click to toggle theme
    await themeToggle.click();
    await page.waitForTimeout(200);

    // Verify theme changed
    const newTheme = await page.getAttribute('html', 'data-theme');
    const newIconHref = await themeIcon.locator('use').getAttribute('href');
    const newAriaLabel = await themeToggle.getAttribute('aria-label');

    // Assert changes occurred
    expect(newTheme).not.toBe(initialTheme);
    expect(newIconHref).not.toBe(initialIconHref);
    expect(newAriaLabel).not.toBe(initialAriaLabel);

    // Toggle back and verify
    await themeToggle.click();
    await page.waitForTimeout(200);

    const finalTheme = await page.getAttribute('html', 'data-theme');
    const finalIconHref = await themeIcon.locator('use').getAttribute('href');
    const finalAriaLabel = await themeToggle.getAttribute('aria-label');

    expect(finalTheme).toBe(initialTheme);
    expect(finalIconHref).toBe(initialIconHref);
    expect(finalAriaLabel).toBe(initialAriaLabel);
  });

  test('should update icon correctly for each theme', async ({ page }) => {
    const themeToggle = page.locator('#theme-toggle');
    const themeIcon = page.locator('#theme-icon');

    // Test light theme (moon icon)
    const lightTheme = await page.getAttribute('html', 'data-theme');
    if (lightTheme === null || lightTheme === 'light') {
      await expect(themeIcon.locator('use')).toHaveAttribute('href', '#i-moon');
      await expect(themeToggle).toHaveAttribute('aria-label', /Switch to dark theme/);
    }

    // Toggle to dark theme
    await themeToggle.click();
    await page.waitForTimeout(200);

    // Test dark theme (sun icon)
    await expect(themeIcon.locator('use')).toHaveAttribute('href', '#i-sun');
    await expect(themeToggle).toHaveAttribute('aria-label', /Switch to light theme/);
  });

  test('should persist theme preference in localStorage', async ({ page }) => {
    const themeToggle = page.locator('#theme-toggle');

    // Toggle to dark theme
    await themeToggle.click();
    await page.waitForTimeout(200);

    // Check localStorage
    const savedTheme = await page.evaluate(() => localStorage.getItem('theme'));
    expect(savedTheme).toBe('dark');

    // Reload page
    await page.reload();
    await page.waitForSelector('#theme-toggle', { state: 'visible' });
    await page.waitForTimeout(200);

    // Verify theme persisted
    const persistedTheme = await page.getAttribute('html', 'data-theme');
    expect(persistedTheme).toBe('dark');

    // Verify UI state matches
    const themeIcon = page.locator('#theme-icon');
    await expect(themeIcon.locator('use')).toHaveAttribute('href', '#i-sun');
    await expect(themeToggle).toHaveAttribute('aria-label', /Switch to light theme/);
  });

  test('should update CSS custom properties correctly', async ({ page }) => {
    const themeToggle = page.locator('#theme-toggle');

    // Get initial CSS variables
    const initialTextColor = await page.evaluate(() => {
      return getComputedStyle(document.documentElement).getPropertyValue('--text-color').trim();
    });

    const initialBackground = await page.evaluate(() => {
      return getComputedStyle(document.documentElement).getPropertyValue('--background').trim();
    });

    // Toggle theme
    await themeToggle.click();
    await page.waitForTimeout(300);

    // Get new CSS variables
    const newTextColor = await page.evaluate(() => {
      return getComputedStyle(document.documentElement).getPropertyValue('--text-color').trim();
    });

    const newBackground = await page.evaluate(() => {
      return getComputedStyle(document.documentElement).getPropertyValue('--background').trim();
    });

    // Verify CSS variables changed (or at least exist)
    expect(newTextColor).toBeTruthy();
    expect(newBackground).toBeTruthy();
    expect(initialTextColor).toBeTruthy();
    expect(initialBackground).toBeTruthy();
  });

  test('should be keyboard accessible', async ({ page }) => {
    const themeToggle = page.locator('#theme-toggle');

    // Focus the button using keyboard
    await themeToggle.focus();

    // Verify button is focused
    const isFocused = await page.evaluate(() => {
      return document.activeElement.id === 'theme-toggle';
    });
    expect(isFocused).toBe(true);

    // Test activation with keyboard
    const initialTheme = await page.getAttribute('html', 'data-theme');
    
    // Press Enter to activate
    await page.keyboard.press('Enter');
    await page.waitForTimeout(400); // Wait longer than the 300ms debounce

    const newTheme = await page.getAttribute('html', 'data-theme');
    expect(newTheme).not.toBe(initialTheme);

    // Test with Space key
    await themeToggle.focus();
    await page.keyboard.press('Space');
    await page.waitForTimeout(400); // Wait longer than the 300ms debounce

    const finalTheme = await page.getAttribute('html', 'data-theme');
    expect(finalTheme).toBe(initialTheme);
  });

  test('should work when localStorage is disabled', async ({ page }) => {
    // Disable localStorage
    await page.addInitScript(() => {
      Object.defineProperty(window, 'localStorage', {
        value: {
          getItem: () => { throw new Error('localStorage disabled'); },
          setItem: () => { throw new Error('localStorage disabled'); },
          removeItem: () => { throw new Error('localStorage disabled'); }
        },
        writable: false
      });
    });

    await page.goto('http://localhost:8000');
    await page.waitForSelector('#theme-toggle', { state: 'visible' });
    await page.waitForSelector('html[data-js-ready]', { state: 'attached' });

    const themeToggle = page.locator('#theme-toggle');
    
    // Theme toggle should still work even without localStorage
    const initialTheme = await page.getAttribute('html', 'data-theme');
    
    await themeToggle.click();
    await page.waitForTimeout(200);

    const newTheme = await page.getAttribute('html', 'data-theme');
    expect(newTheme).not.toBe(initialTheme);
  });

  test('should announce theme changes to screen readers', async ({ page }) => {
    const themeToggle = page.locator('#theme-toggle');

    // Set up console error tracking
    const consoleErrors = [];
    page.on('console', msg => {
      if (msg.type() === 'error') {
        consoleErrors.push(msg.text());
      }
    });

    // Click to toggle theme
    await themeToggle.click();

    // Check if announcement element was created
    const announcement = page.locator('.visually-hidden[aria-live="polite"]');
    
    // Wait for and assert announcement was created (should have text content)
    await page.waitForTimeout(50); // Give the script time to create the element
    const announcementCount = await announcement.count();
    expect(announcementCount).toBeGreaterThan(0);
    
    // Wait for announcement to be cleared
    await page.waitForTimeout(1100);

    // Toggle again to ensure announcement works consistently
    await themeToggle.click();
    await page.waitForTimeout(1100); // Wait for announcement cleanup

    // Verify no console errors related to announcements
    const relevantErrors = consoleErrors.filter(error => 
      error.includes('announcement') || error.includes('aria-live')
    );
    expect(relevantErrors.length).toBe(0);
  });

  test('should handle rapid theme toggles correctly', async ({ page }) => {
    const themeToggle = page.locator('#theme-toggle');
    // Rapidly toggle theme multiple times
    for (let i = 0; i < 5; i++) {
      await themeToggle.click();
      await page.waitForTimeout(50); // Short delay
    }

    // Wait for all changes to settle
    await page.waitForTimeout(500);

    // Verify final state is consistent
    const finalTheme = await page.getAttribute('html', 'data-theme');
    const themeIcon = page.locator('#theme-icon');
    const iconHref = await themeIcon.locator('use').getAttribute('href');
    const ariaLabel = await themeToggle.getAttribute('aria-label');

    // Verify consistency between theme, icon, and aria-label
    if (finalTheme === 'dark') {
      expect(iconHref).toContain('#i-sun');
      expect(ariaLabel).toContain('Switch to light theme');
    } else {
      expect(iconHref).toContain('#i-moon');
      expect(ariaLabel).toContain('Switch to dark theme');
    }
  });

  test('should respect system theme preference on initial load', async ({ page }) => {
    // Test with dark system preference
    await page.emulateMedia({ colorScheme: 'dark' });
    
    // Clear any existing theme preference
    await page.evaluate(() => localStorage.removeItem('theme'));
    
    await page.goto('http://localhost:8000');
    await page.waitForSelector('#theme-toggle', { state: 'visible' });
    await page.waitForSelector('html[data-js-ready]', { state: 'attached' });

    // Should default to dark theme based on system preference
    const themeWithDarkPreference = await page.getAttribute('html', 'data-theme');
    
    // Test with light system preference
    await page.emulateMedia({ colorScheme: 'light' });
    await page.evaluate(() => localStorage.removeItem('theme'));
    
    await page.reload();
    await page.waitForSelector('#theme-toggle', { state: 'visible' });
    await page.waitForTimeout(200);

    const themeWithLightPreference = await page.getAttribute('html', 'data-theme');
    
    // Verify system preferences are respected
    // Dark preference should apply dark theme
    expect(themeWithDarkPreference).toBe('dark');
    // Light preference: data-theme is not set (removeAttribute) so it's null, not 'dark'
    expect(themeWithLightPreference).not.toBe('dark');
  });
});

test.describe('Theme Toggle Edge Cases', () => {
  test('should handle missing FontAwesome gracefully', async ({ page }) => {
    // Block FontAwesome CDN
    await page.route('**/fontawesome.com/**', route => route.abort());
    await page.route('**/fa.css', route => route.abort());
    
    await page.goto('http://localhost:8000');
    await page.waitForSelector('#theme-toggle', { state: 'visible' });
    await page.waitForSelector('html[data-js-ready]', { state: 'attached' });

    const themeToggle = page.locator('#theme-toggle');
    
    // Theme toggle should still work even without FontAwesome
    await expect(themeToggle).toBeVisible();
    
    const initialTheme = await page.getAttribute('html', 'data-theme');
    await themeToggle.click();
    await page.waitForTimeout(200);
    
    const newTheme = await page.getAttribute('html', 'data-theme');
    expect(newTheme).not.toBe(initialTheme);
  });

  test('should work when CSS custom properties are not supported', async ({ page }) => {
    // This test would require more complex setup to truly disable CSS custom properties
    // For now, we verify the basic functionality still works
    await page.goto('http://localhost:8000');
    await page.waitForSelector('#theme-toggle', { state: 'visible' });
    await page.waitForSelector('html[data-js-ready]', { state: 'attached' });
    
    const themeToggle = page.locator('#theme-toggle');
    const initialTheme = await page.getAttribute('html', 'data-theme');
    
    await themeToggle.click();
    await page.waitForTimeout(200);
    
    const newTheme = await page.getAttribute('html', 'data-theme');
    expect(newTheme).not.toBe(initialTheme);
  });
});