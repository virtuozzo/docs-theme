// The search field in the sidebar: the clear button, and the "has text" state of the form.
// (The search itself is search.js, loaded on the search page only: scripts.html.)
document.addEventListener('click', function (event) {
    if (!event.target.closest || !event.target.closest('.clear-search')) return;
    var form = document.querySelector('.search-box-side form');
    if (form) {
        form.classList.remove('active');
        var field = form.querySelector('[name="s"]');
        if (field) field.value = '';
    }
    var results = document.getElementById('search-results');
    if (results) {
        var note = document.createElement('p');
        note.textContent = results.getAttribute('data-enter-query') || 'Please enter search query...';
        results.replaceChildren(note);
    }
});
document.addEventListener('keyup', function (event) {
    var field = event.target;
    if (!field.matches || !field.matches('.search-box-side input')) return;
    var form = field.closest('form');
    if (form) form.classList.toggle('active', field.value !== '');
});
