import { pgFixture,listen } from './pg-fixture.js';
import { fixtureProvider } from './fixture-provider.js';
import { createApp } from '../server/app.js';
const fixture=await pgFixture();
const http=await listen(createApp({store:fixture.store,provider:fixtureProvider(),secret:'automated-browser-fixture-key-only',origins:['http://127.0.0.1:5174']}),4021);
console.log('Browser fixture listening at '+http.url);
