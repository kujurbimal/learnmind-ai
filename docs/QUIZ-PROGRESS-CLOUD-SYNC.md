# Quiz progress cloud sync

## What changed
- Generated lesson quiz completion now records lesson ID, title, course, grade, score, total, percent, and completion timestamp.
- A small shared browser module writes progress to Firestore under the authenticated student's path:
  `students/{uid}/quizProgress/{lessonId}`.
- Browser localStorage remains a fallback for users who are signed in but cannot reach Firestore, and for users not signed in.
- The Student Portal Profile tab merges cloud progress with the existing local progress and shows completion counts.

## Firebase setup
This feature reuses the Firebase config and the named Firebase app `student-portal` already initialized by `student-portal.html`. No new API key or service credential is introduced.

### Firestore security rules — merge this into your existing rules
Do not replace your complete Firestore rules with this snippet; the existing materials/admin rules are not included here. Add a matching nested path rule inside your existing `match /databases/{database}/documents`:

```javascript
match /students/{studentUid}/quizProgress/{lessonId} {
  allow read, create, update: if request.auth != null
    && request.auth.uid == studentUid
    && request.resource.data.lessonId == lessonId
    && request.resource.data.keys().hasOnly([
      'lessonId', 'title', 'course', 'grade', 'score', 'total',
      'percent', 'completedAt', 'updatedAt'
    ])
    && request.resource.data.score is int
    && request.resource.data.total is int
    && request.resource.data.percent is int
    && request.resource.data.score >= 0
    && request.resource.data.score <= request.resource.data.total
    && request.resource.data.total > 0
    && request.resource.data.percent >= 0
    && request.resource.data.percent <= 100;
  allow delete: if request.auth != null && request.auth.uid == studentUid;
}
```

For reads, `request.resource` is not available in Firestore rules. Therefore use separate clauses to keep read rules valid:

```javascript
match /students/{studentUid}/quizProgress/{lessonId} {
  allow read, delete: if request.auth != null && request.auth.uid == studentUid;
  allow create, update: if request.auth != null
    && request.auth.uid == studentUid
    && request.resource.data.lessonId == lessonId
    && request.resource.data.keys().hasOnly([
      'lessonId', 'title', 'course', 'grade', 'score', 'total',
      'percent', 'completedAt', 'updatedAt'
    ])
    && request.resource.data.score is int
    && request.resource.data.total is int
    && request.resource.data.percent is int
    && request.resource.data.score >= 0
    && request.resource.data.score <= request.resource.data.total
    && request.resource.data.total > 0
    && request.resource.data.percent >= 0
    && request.resource.data.percent <= 100;
}
```

## Manual smoke test
1. Deploy the merged rules in Firebase Console → Firestore Database → Rules.
2. Open the deployed Student Portal, sign in, and open a generated lesson.
3. Complete and check all quiz questions; the completion message should report cloud sync.
4. Open the portal on another browser/device with the same account. Profile should show the progress count.
5. Sign in as a different student and verify their progress is not visible.
6. Temporarily block Firestore access and verify browser-local fallback still works.

The workflow's AI generation and review process is unchanged. Passing its AI/structural checks is not a guarantee of curriculum accuracy; educator review is still recommended.
