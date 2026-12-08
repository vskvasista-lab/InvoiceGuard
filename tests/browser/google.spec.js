import {test,expect} from '@playwright/test';

for(const path of ['/login','/signup']){
  test('Google SDK callback fixture exchanges credential on '+path,async({page})=>{
    await page.route('**/api/health',route=>route.fulfill({json:{backend:'online',authConfigured:true,databaseConfigured:true,googleClientId:'fixture.apps.googleusercontent.com'}}));
    await page.route('**/api/invoices',route=>route.fulfill({json:[]}));
    await page.route('https://accounts.google.com/gsi/client',route=>route.fulfill({
      contentType:'application/javascript',body:`
        let callback;
        window.google={accounts:{id:{
          initialize:options=>callback=options.callback,
          renderButton:(host,options)=>{
            const button=document.createElement('button');
            button.textContent=options.text==='signup_with'?'Sign up with Google':'Sign in with Google';
            button.onclick=()=>callback({credential:'fixture-credential'});
            host.appendChild(button);
          }
        }}};
      `
    }));
    await page.route('**/api/auth/google',async route=>{
      const fields=route.request().postDataJSON();
      if(path==='/login' && !fields.password){
        return route.fulfill({status:409,json:{code:'confirm_password',email:'reader@example.test',error:'Confirm password'}});
      }
      expect(fields).toEqual(path==='/login'?{credential:'fixture-credential',password:'fixture-password'}:{credential:'fixture-credential'});
      await route.fulfill({json:{token:'fixture-session',email:'reader@example.test'}});
    });
    await page.goto(path);
    await page.getByRole('button',{name:path==='/signup'?'Sign up with Google':'Sign in with Google',exact:true}).click();
    if(path==='/login'){
      await expect(page.getByRole('heading',{name:'Confirm your account'})).toBeVisible();
      await page.getByLabel('InvoiceGuard password').fill('fixture-password');
      await page.getByRole('button',{name:'Continue with Google'}).click();
    }
    await expect(page).toHaveURL(/\/$/);
    await expect(page.getByRole('heading',{name:'Reconcile invoices with precision.'})).toBeVisible();
    expect(await page.evaluate(()=>sessionStorage.getItem('ig.email'))).toBe('reader@example.test');
  });
}
