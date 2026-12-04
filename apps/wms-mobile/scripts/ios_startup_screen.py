"""Finite states for the owned app's fresh, unauthenticated startup screenshot."""
import re
import unicodedata


def startup_screen(texts, push_configured):
    text=unicodedata.normalize('NFKD',' '.join(texts).lower().replace('đ','d')).encode('ascii','ignore').decode()
    text=re.sub(r'[^a-z0-9\s]','',text)
    text=' '.join(text.split())
    login={'email':'email' in text,'password':'mat khau' in text,'login':'dang nhap' in text}
    consent={
        'ownedAppNamed':'hoa nam scanner' in text,
        'notificationTitle':'would like to send you notifications' in text,
        'notificationExplanation':'notifications may include alerts' in text and 'icon badges' in text,
        'denyButton':'dont allow' in text,
        'separateAllowButton':len(re.findall(r'\ballow\b',text))>=2,
        'loginEmailBehindPrompt':login['email'],
        'nativeFirebaseConfigured':push_configured is True,
    }
    # Keep partial login checks false. The OS consent modal is a separate,
    # expected startup state; this never claims the post-consent login was tested.
    other_permission='would like' in text or 'dont allow' in text
    state='EXPECTED_INITIAL_NOTIFICATION_CONSENT' if all(consent.values()) else 'LOGIN_VISIBLE' if all(login.values()) and not other_permission else 'UNRECOGNIZED'
    return {'state':state,'loginScreenTextChecks':login,'notificationConsentChecks':consent,
            'postConsentInteractionVerified':False}
