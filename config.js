// Settings for "Sign in with Google".
//
// 1. Go to https://console.cloud.google.com/apis/credentials
// 2. Create credentials → OAuth client ID → Application type: Web application
// 3. Under "Authorized JavaScript origins" add the address you open the app from,
//    for example http://localhost:8000 and the website address (https://YOUR-PROJECT.web.app).
// 4. Paste the client ID below.
//
// firebase: the website's cloud storage (each user's data, saved in their account).
// Copy these values from Firebase console → Project settings → Your apps → Web app → "SDK setup and configuration" (Config).
// While they are empty, or when the app runs on localhost, data is saved only in that browser.
window.ORBIT_CONFIG = {
  googleClientId: '945871103541-fb0epmki8ck2lbqikcnddpls7cv45fma.apps.googleusercontent.com',
  firebase: {
    apiKey: 'AIzaSyDtMY3G12oEcGBdMeB-Frvjx3bMQPtakDk',
    authDomain: 'orbit-manager-6e3f9.firebaseapp.com',
    projectId: 'orbit-manager-6e3f9',
    appId: '1:382711665492:web:620b6ea5d7a4d6f78aaec1'
  }
};
