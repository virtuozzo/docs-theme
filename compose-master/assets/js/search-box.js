// The search box of every page: the header's search panel and the field in the sidebar.
// (The search itself is search.js, loaded on the search page only: scripts.html.)
$(function () {
    $('.header-search--button').click(function () {
        $('#search-outer').toggleClass('open')
    });

    $('.search-box--close').click(function () {
        $('#search-outer').toggleClass('open')
    });


});

$(document).on('click', '.clear-search', function (e) {
    $('.search-box-side form').removeClass('active').find('[name="s"]').val('');
    var results = $('#search-results');
    results.html($('<p>').text(results.attr('data-enter-query') || 'Please enter search query...'));
});
$(document).on('keyup', '.search-box-side input', function (e) {
    var form = $(this).closest('form');
    if ($(this).val() !== '') {
        form.addClass('active');
    } else {
        form.removeClass('active');
    }
});
